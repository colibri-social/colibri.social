import "../app.css";
import type {
	ChannelView,
	NotificationView,
	SpaceRef,
} from "@colibri-social/sdk";
import type { LiveStatus } from "@colibri-social/sdk/live";
import { clearToasts, setAppActive } from "@colibri-social/ui";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import { LiveStatusContext } from "../data/live-context";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext } from "../data/store";
import { createDeviceNotifications } from "../native/notifications/device";
import type {
	OsActivation,
	OsNotification,
	OsNotifier,
	OsPermission,
} from "../native/notifications/index";
import { type Push, pushActivations } from "../native/push/index";
import { Providers } from "../providers";
import type { Layer, Root } from "./layers";
import { NotificationHost } from "./NotificationHost";

const HQ = "did:plc:colibrihqspace2a4b6c8d";

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 30));
	}
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	setAppActive(undefined);
	clearToasts();
	document.body.innerHTML = "";
});

const fakeNotifier = (permission: OsPermission = "granted") => {
	const shown: OsNotification[] = [];
	const dismissed: string[] = [];
	let cleared = 0;
	let activate: ((activation: OsActivation) => void) | undefined;

	const notifier: OsNotifier = {
		kind: "native",
		permission: async () => permission,
		requestPermission: async () => permission,
		show: async (notification) => {
			shown.push(notification);
		},
		dismiss: async (target) => {
			dismissed.push(target);
		},
		clearAll: async () => {
			cleared += 1;
		},
		onActivation: (handler) => {
			activate = handler;

			return () => {
				activate = undefined;
			};
		},
	};

	return {
		notifier,
		shown,
		dismissed,
		cleared: () => cleared,
		activate: (activation: OsActivation) => activate?.(activation),
	};
};

const fakePush = (active = true) => {
	const live: boolean[] = [];
	const dismissed: (string | undefined)[] = [];
	const [isActive] = createSignal(active);

	const push: Push = {
		kind: "apns",
		active: isActive,
		enable: async () => active,
		reassert: async () => {},
		disable: async () => {},
		watch: () => () => {},
		setLive: (next) => {
			if (live.at(-1) !== next) live.push(next);
		},
		dismiss: async (target) => {
			dismissed.push(target);
		},
		dismissRead: async () => {},
	};

	return { push, live, dismissed };
};

const mount = (
	options: {
		enabled?: boolean;
		permission?: OsPermission;
		push?: Push;
		live?: () => LiveStatus;
	} = {},
) => {
	setLatency(0);

	if (options.permission === "default") {
		localStorage.removeItem("colibri:notification-prompt-answered");
	}

	if (options.enabled === false) {
		localStorage.setItem("colibri:native-notifications", "false");
	}

	const source = createMockSource({ live: false });
	const store = createDataStore(source);
	const os = fakeNotifier(options.permission);
	const play = vi.fn();
	const [root, setRoot] = createSignal<Root>({ tab: "profile" });
	const [mounted, setMounted] = createSignal<Layer[]>([]);

	const stack = {
		root,
		mounted,
		depth: () => mounted().length,
		setRoot: vi.fn(setRoot),
		push: vi.fn(),
		popTo: vi.fn((next: number) => setMounted((list) => list.slice(0, next))),
		confirmLeave: (_next: number, action: () => void) => action(),
	};

	const host = document.createElement("div");

	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<LiveStatusContext.Provider
						value={{
							status: options.live ?? (() => "open"),
							retryAt: () => undefined,
							retry: () => {},
						}}
					>
						<NotificationHost
							stack={stack}
							notifier={async () => os.notifier}
							device={createDeviceNotifications(async () => os.notifier)}
							play={play}
							{...(options.push ? { push: options.push } : {})}
							listenForPush={() => () => {}}
						/>
					</LiveStatusContext.Provider>
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	const hq = source.world.spaces.find((space) => space.seed.key === "hq");

	const channel = hq?.channels.find(
		(entry) => entry.view.type === "social.colibri.beta.channel.text",
	)?.view as ChannelView | undefined;

	if (!channel) throw new Error("HQ needs a text channel");

	return { source, store, os, play, stack, channel, setRoot, setMounted };
};

let counter = 0;

const notification = (
	channel: SpaceRef,
	overrides: Partial<NotificationView> = {},
): NotificationView => {
	counter += 1;

	const now = new Date().toISOString();

	return {
		id: `host-test-${counter}`,
		kind: "mention",
		author: {
			did: "did:plc:hostauthor",
			handle: "ada.test",
			displayName: "Ada Host",
		},
		channel,
		community: HQ,
		indexedAt: now,
		message: {
			rkey: `h${counter}`,
			text: `Ping number ${counter}`,
			attachments: [],
			channel,
			author: { did: "did:plc:hostauthor", handle: "ada.test" },
			createdAt: now,
		},
		...overrides,
	} as unknown as NotificationView;
};

const toasts = () => {
	return document.querySelectorAll("[data-message-toast]");
};

it("shows a toast and pings while the app is in front", async () => {
	const { source, store, os, play, channel } = mount();

	await until(() => !!store.communities.value());

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => toasts().length === 1);
	expect(play).toHaveBeenCalledWith("ping");
	expect(os.shown).toHaveLength(0);
});

it("posts an OS notification with its Space and channel while hidden", async () => {
	const { source, store, os, play, channel } = mount();

	await until(() => !!store.communities.value());
	await wait(50);
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => os.shown.length === 1);

	const hq = store.spaceByKey(HQ);

	expect(os.shown[0]).toMatchObject({
		title: "Ada Host",
		subtitle: `Mentioned you · ${hq?.name} › #${channel.name}`,
		channel: channel.space,
		authorDid: "did:plc:hostauthor",
	});

	expect(play).toHaveBeenCalledWith("ping");
	expect(toasts()).toHaveLength(0);
});

it("alerts for the open channel while the window is blurred", async () => {
	const { source, store, os, play, channel } = mount();

	await until(() => !!store.communities.value());
	store.setViewing(channel.space);
	await wait(50);
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => os.shown.length === 1);
	expect(play).toHaveBeenCalledWith("ping");
	expect(toasts()).toHaveLength(0);
	store.setViewing(undefined);
});

it("skips the alert for a message rendered while its channel was on screen", async () => {
	const { source, store, os, play, channel } = mount();

	await until(() => !!store.communities.value());
	store.setViewing(channel.space);
	await wait(50);

	const view = notification(channel.space);
	const message = view.message;

	if (!message) throw new Error("the notification needs a message");

	source.emit({
		$type: "messageEvent",
		event: "create",
		channel: channel.space,
		message,
	});

	setAppActive(false);
	source.emit({ $type: "notificationEvent", notification: view });
	await wait(150);
	expect(os.shown).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => os.shown.length === 1);
	store.setViewing(undefined);
});

it("only pings while hidden when device notifications are off", async () => {
	const { source, store, os, play, channel } = mount({ enabled: false });

	await until(() => !!store.communities.value());
	await wait(50);
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => play.mock.calls.length === 1);
	await wait(100);
	expect(os.shown).toHaveLength(0);
});

it("stays silent in do not disturb", async () => {
	const { source, store, os, play, channel } = mount();

	await until(() => !!store.communities.value());
	await store.setOnlineState("dnd");
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await wait(200);
	expect(play).not.toHaveBeenCalled();
	expect(os.shown).toHaveLength(0);
});

it("opens the conversation when a notification is clicked", async () => {
	const { store, os, stack, channel } = mount();

	await until(() => !!store.communities.value());
	await wait(50);
	os.activate({ channel: channel.space, rkey: "h1" });
	expect(stack.setRoot).toHaveBeenCalledWith({ tab: "spaces", space: HQ });

	expect(stack.push).toHaveBeenCalledWith(
		expect.objectContaining({ kind: "chat", space: HQ }),
	);
});

it("opens a thread from a notification without stacking on the old screens", async () => {
	const { store, os, stack, channel, setMounted } = mount();

	await until(() => !!store.communities.value());
	await wait(50);

	setMounted([
		{ kind: "chat", space: HQ, channel: "other" },
		{ kind: "members", space: HQ, channel: "other" },
	]);

	const thread = `${channel.space.replace(/\/[^/]+$/, "")}/t1`;

	os.activate({ channel: channel.space, thread, rkey: "h1" });
	expect(stack.popTo).toHaveBeenCalledWith(0);
	expect(stack.push).toHaveBeenCalledTimes(1);

	expect(stack.push).toHaveBeenCalledWith(
		expect.objectContaining({ kind: "thread", space: HQ, thread: "t1" }),
	);
});

it("shows no toast and no ping while settings are open", async () => {
	const { source, store, os, play, channel, setRoot, setMounted } = mount();

	await until(() => !!store.communities.value());
	setRoot({ tab: "settings" });

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await wait(150);
	expect(toasts()).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
	expect(os.shown).toHaveLength(0);
	setRoot({ tab: "spaces", space: HQ });
	setMounted([{ kind: "settings", page: "appearance" }]);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await wait(150);
	expect(toasts()).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});

it("drops a showing toast once settings open so it can't navigate over them", async () => {
	const { source, store, stack, channel, setMounted } = mount();

	await until(() => !!store.communities.value());

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => toasts().length === 1);
	setMounted([{ kind: "settings" }]);
	await until(() => toasts().length === 0);
	expect(stack.push).not.toHaveBeenCalled();
});

it("shows no toast over Manage Space and drops one when it opens", async () => {
	const { source, store, play, channel, setMounted } = mount();

	await until(() => !!store.communities.value());

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => toasts().length === 1);
	setMounted([{ kind: "admin", space: HQ, page: "bridges" }]);
	await until(() => toasts().length === 0);
	play.mockClear();

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space, { id: "while-managing" }),
	});

	await wait(150);
	expect(toasts()).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});

it("pings without a toast while the inbox is open and drops one when it opens", async () => {
	const { source, store, play, channel, setRoot, setMounted } = mount();

	await until(() => !!store.communities.value());

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => toasts().length === 1);
	setMounted([{ kind: "inbox" }]);
	await until(() => toasts().length === 0);
	play.mockClear();

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space, { id: "inbox-modal" }),
	});

	await wait(150);
	expect(toasts()).toHaveLength(0);
	expect(play).toHaveBeenCalledWith("ping");
	setMounted([]);
	setRoot({ tab: "inbox" });

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space, { id: "inbox-tab" }),
	});

	await wait(150);
	expect(toasts()).toHaveLength(0);
});

it("marks a cold-launch activation read by channel and rkey before the inbox loads", async () => {
	const { source, store, os, stack, channel } = mount();
	const markRead = vi.spyOn(source, "markRead");
	const seen = vi.spyOn(source, "updateSeenForMessage");

	await until(() => !!store.communities.value());
	await wait(50);
	setLatency(400);
	void store.notifications.reload();
	expect(store.notifications.status()).toBe("loading");

	const pending = notification(channel.space, { id: "cold-launch" });

	os.activate({ channel: channel.space, rkey: pending.message?.rkey });
	expect(markRead).toHaveBeenCalledWith(channel.space, pending.message?.rkey);

	expect(stack.push).toHaveBeenCalledWith(
		expect.objectContaining({ kind: "chat", space: HQ }),
	);

	source.emit({ $type: "notificationEvent", notification: pending });
	await until(() => seen.mock.calls.length > 0);

	expect(seen).toHaveBeenCalledWith(
		expect.objectContaining({
			channel: channel.space,
			message: { did: "did:plc:hostauthor", rkey: pending.message?.rkey },
		}),
	);
});

it("stays quiet for a channel while a thread is open beside it and after it closes", async () => {
	const { source, store, play, channel } = mount();

	await until(() => !!store.communities.value());

	const thread: SpaceRef = `at:space/${HQ}/social.colibri.beta.thread/beside`;
	const other: SpaceRef = `at:space/${HQ}/social.colibri.beta.channel.text/elsewhere`;
	const hideChannel = store.showChannel(channel.space);
	const hideThread = store.showChannel(thread);

	const notify = (target: SpaceRef) => {
		source.emit({
			$type: "notificationEvent",
			notification: notification(target),
		});
	};

	notify(channel.space);
	await wait(150);
	expect(toasts()).toHaveLength(0);

	hideThread();
	notify(channel.space);
	await wait(150);
	expect(toasts()).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();

	notify(other);
	await until(() => toasts().length === 1);
	expect(play).toHaveBeenCalledWith("ping");
	hideChannel();
});

it("dismisses the channel's notifications once it's on screen", async () => {
	const { store, os, channel } = mount();

	await until(() => !!store.communities.value());
	store.setViewing(channel.space);
	await until(() => os.dismissed.includes(channel.space));
	store.setViewing(undefined);
});

it("clears every OS notification when everything is marked read", async () => {
	const { source, store, os } = mount();

	await until(() => !!store.communities.value());

	source.emit({
		$type: "seenEvent",
		unread: 0,
		seenAt: new Date().toISOString(),
	} as never);

	await until(() => os.cleared() === 1);
});

it("asks once to turn notifications on and remembers a dismissal", async () => {
	const { store } = mount({ permission: "default" });

	await until(() => !!store.communities.value());

	await until(
		() => !!document.body.textContent?.includes("Turn on notifications?"),
	);

	const notNow = Array.from(document.querySelectorAll("button")).find(
		(button) => button.textContent === "Not now",
	);

	notNow?.click();

	await until(
		() => !document.body.textContent?.includes("Turn on notifications?"),
	);

	expect(localStorage.getItem("colibri:notification-prompt-answered")).toBe(
		"true",
	);
});

it("leaves background delivery to push while push is on", async () => {
	const { push } = fakePush();
	const { source, store, os, play, channel } = mount({ push });

	await until(() => !!store.communities.value());
	await wait(50);
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await wait(200);
	expect(os.shown).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});

it("keeps the in-app toast in front while push is on", async () => {
	const { push } = fakePush();
	const { source, store, os, play, channel } = mount({ push });

	await until(() => !!store.communities.value());

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => toasts().length === 1);
	expect(play).toHaveBeenCalledWith("ping");
	expect(os.shown).toHaveLength(0);
});

it("falls back to OS notifications when push registration failed", async () => {
	const { push } = fakePush(false);
	const { source, store, os, channel } = mount({ push });

	await until(() => !!store.communities.value());
	await wait(50);
	setAppActive(false);

	source.emit({
		$type: "notificationEvent",
		notification: notification(channel.space),
	});

	await until(() => os.shown.length === 1);
});

it("marks delivery live only while connected and in front", async () => {
	const fake = fakePush();
	const [status, setStatus] = createSignal<LiveStatus>("connecting");
	const { store } = mount({ push: fake.push, live: status });

	await until(() => !!store.communities.value());
	setStatus("open");
	await until(() => fake.live.at(-1) === true);
	setAppActive(false);
	await until(() => fake.live.at(-1) === false);
	setAppActive(true);
	await until(() => fake.live.at(-1) === true);
	setStatus("reconnecting");
	await until(() => fake.live.at(-1) === false);
});

it("clears pushed notifications for the channel on screen", async () => {
	const fake = fakePush();
	const { store, channel } = mount({ push: fake.push });

	await until(() => !!store.communities.value());
	store.setViewing(channel.space);
	await until(() => fake.dismissed.includes(channel.space));
	store.setViewing(undefined);
});

it("opens the conversation from a push tap", async () => {
	const { store, stack, channel } = mount({ push: fakePush().push });

	await until(() => !!store.communities.value());
	pushActivations.emit({ channel: channel.space, rkey: "h1" });
	expect(stack.setRoot).toHaveBeenCalledWith({ tab: "spaces", space: HQ });

	expect(stack.push).toHaveBeenCalledWith(
		expect.objectContaining({ kind: "chat", space: HQ }),
	);
});

it("applies Mark as read actions taken from the notification shade", async () => {
	const acked: string[] = [];

	const actions = window as {
		__colibriNotificationActions?: {
			pendingMarkRead: () => string;
			ackMarkRead: (channelUri: string) => void;
		};
	};

	let pending: unknown[] = [];

	actions.__colibriNotificationActions = {
		pendingMarkRead: () => JSON.stringify(pending),
		ackMarkRead: (channelUri) => acked.push(channelUri),
	};

	try {
		const { source, store, channel } = mount({ push: fakePush().push });
		const markRead = vi.spyOn(source, "markRead");

		await until(() => !!store.communities.value());

		pending = [
			{
				channelUri: channel.space,
				messageUri: `${channel.space}/did:plc:hostauthor/social.colibri.beta.message/h9`,
				actionedAt: Date.now(),
			},
		];

		window.dispatchEvent(new Event("colibri-mark-read-pending"));
		await until(() => acked.length === 1);
		expect(markRead).toHaveBeenCalledWith(channel.space, "h9");
		expect(acked).toEqual([channel.space]);
	} finally {
		delete actions.__colibriNotificationActions;
	}
});

const hiddenAlert = async (
	setup: (mounted: ReturnType<typeof mount>) => unknown,
	overrides: Partial<NotificationView>,
) => {
	const mounted = mount();

	await until(() => !!mounted.store.communities.value());
	await setup(mounted);
	await wait(50);
	setAppActive(false);

	mounted.source.emit({
		$type: "notificationEvent",
		notification: notification(mounted.channel.space, overrides),
	});

	await wait(200);

	return mounted;
};

it("stays quiet for plain messages in a mentions-only Space", async () => {
	const { os, play } = await hiddenAlert(
		({ store }) => store.spaceNotifications.setLevel(HQ, "mentionsAndReplies"),
		{ kind: "message" },
	);

	expect(os.shown).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});

it("still alerts for mentions in a mentions-only Space", async () => {
	const { os } = await hiddenAlert(
		({ store }) => store.spaceNotifications.setLevel(HQ, "mentionsAndReplies"),
		{ kind: "mention" },
	);

	expect(os.shown).toHaveLength(1);
});

it("stays quiet for plain messages in a muted Space", async () => {
	const { os, play } = await hiddenAlert(
		({ store }) => store.spaceNotifications.setMuted(HQ, true),
		{ kind: "message" },
	);

	expect(os.shown).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});

it("stays quiet for plain messages in a muted channel", async () => {
	const { os, play } = await hiddenAlert(
		({ store, channel }) => store.setMuted(channel.space, true),
		{ kind: "message" },
	);

	expect(os.shown).toHaveLength(0);
	expect(play).not.toHaveBeenCalled();
});
