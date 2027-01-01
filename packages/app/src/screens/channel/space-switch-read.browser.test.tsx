import "../../app.css";
import type { SpaceRef } from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { skeyOf } from "../../data/ids";
import { createMessageCache } from "../../data/message-cache";
import {
	createMockSource,
	type MockSource,
	setLatency,
} from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { DesktopShell } from "../../shell/desktop/DesktopShell";
import { DEV_PATH, HQ, main, TEXT, until, wait } from "./desktop-test-kit";

const DEV = `at:space/${HQ}/${TEXT}/dev` as SpaceRef;
const OTHER_SPACE = "did:plc:nightowlsartclub3e5f7g9h";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	setLatency(0);
	localStorage.removeItem(DEVICE_KEYS.lastChannel(HQ));
});

type Options = {
	unread?: number;
	thread?: "cached" | "uncached";
	visited?: boolean;
};

const mountElsewhere = async (options: Options = {}) => {
	setLatency(0);
	await page.viewport(1440, 900);
	localStorage.setItem(DEVICE_KEYS.lastChannel(HQ), "dev");

	history.replaceState(
		null,
		"",
		options.visited ? DEV_PATH : `/app/c/${OTHER_SPACE}`,
	);

	const base = createMockSource({ live: false });
	const live = { messages: true, listDelay: 0 };

	const space = base.world.spaces.find((entry) => entry.did === HQ);
	const dev = space?.channels.find((entry) => entry.view.space === DEV);

	const thread = space?.threads.find(
		(entry) => entry.view.name === "Spring tuning",
	);

	const author = space?.members.find(
		(member) => member.actor.did !== base.world.viewerDid,
	)?.actor.did;

	if (!space || !dev || !thread || !author) throw new Error("Seed changed");

	const target = options.thread ? thread.view.space : DEV;

	const say = (count: number) => {
		for (let index = 0; index < count; index++) {
			base.simulateMessage({
				author,
				channel: target,
				text: `While away ${index + 1}`,
			});
		}
	};

	const listAll = async () => {
		const page = await base.listMessages({ channel: target, limit: 60 });

		return {
			cursor: page.cursor,
			items: page.items.slice().sort((a, b) => a.rkey.localeCompare(b.rkey)),
		};
	};

	if (options.thread) say(20);

	const before = await listAll();
	const lastRead = before.items.at(-1);

	if (!lastRead) throw new Error("Seed changed");

	const threadStatus = () => {
		return {
			channel: target,
			cursor: lastRead.rkey,
			hasUnread: true,
			unreadMentions: 0,
		};
	};

	const source = {
		...base,
		...(options.visited
			? { watchChannel: () => () => {}, viewChannel: () => {} }
			: {}),
		listUnreadStatus: async (community) => {
			const statuses = await base.listUnreadStatus(community);

			return options.thread && community === HQ
				? [...statuses, threadStatus()]
				: statuses;
		},
		listMessages: async (params) => {
			if (params.channel === target) await wait(live.listDelay);

			return base.listMessages(params);
		},
		subscribe: (listener) => {
			return base.subscribe((event) => {
				if (event.$type === "seenEvent") return;
				if (!live.messages && event.$type === "messageEvent") return;

				listener(event);
			});
		},
	} satisfies MockSource;

	dev.readCursor = (
		await base.listMessages({ channel: DEV, limit: 1 })
	).items[0]?.rkey;

	const unreadCount = options.unread ?? 1;

	if (!options.visited) say(unreadCount);

	const cache = createMessageCache({ namespace: "space-switch", kv: null });

	if (!options.visited && options.thread !== "uncached") {
		cache.offer(target, before.items, {
			cursor: before.cursor,
			hasMore: !!before.cursor,
			readCursor: lastRead.rkey,
		});
	}

	const [epoch, setEpoch] = createSignal<number | undefined>(1);
	const store = createDataStore(source, { cache, live: { epoch } });

	if (options.thread) {
		store.rememberPane(HQ, {
			kind: "thread",
			chat: "dev",
			channel: "dev",
			thread: skeyOf(target),
			presentation: "full",
		});
	}

	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<DesktopShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	const switchTo = async (did: string) => {
		await until(() => !!document.querySelector(`[data-rail-id="${did}"]`));

		document
			.querySelector<HTMLElement>(`[data-rail-id="${did}"] button`)
			?.click();
	};

	await until(() => !!main()?.querySelector("article[data-message-key]"));
	await wait(500);

	if (options.visited) {
		await switchTo(OTHER_SPACE);
		await until(() => location.pathname.includes(OTHER_SPACE));
		await wait(300);
		live.messages = false;
		say(unreadCount);
		live.messages = true;
		setEpoch(2);
	} else if (!options.thread) {
		await until(() => store.space(space.view).unread("dev").hasUnread);
	}

	const unread = () => {
		return store.space(space.view).unread(skeyOf(target));
	};

	const newest = (await listAll()).items.at(-1);

	if (!newest) throw new Error("Seed changed");

	const switchToHq = async () => {
		live.listDelay = 400;
		await switchTo(HQ);
		await until(() => location.pathname.startsWith(DEV_PATH));

		await until(
			() => store.channel(target).messages().at(-1)?.rkey === newest.rkey,
		);

		await until(() => store.channel(target).confirmed());
		await wait(600);
	};

	return { store, cached: before.items, newest, switchToHq, unread };
};

const pane = () => {
	return document.querySelector<HTMLElement>("[data-thread-full]") ?? main();
};

const placement = () => {
	const scroller = pane().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	);

	if (!scroller) throw new Error("No message list");

	const marker = scroller.querySelector<HTMLElement>("[data-new-messages]");
	const box = scroller.getBoundingClientRect();

	return {
		marker: marker ? marker.getBoundingClientRect().top - box.top : undefined,
		gap: scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight,
		height: box.height,
	};
};

const expectMarkerAtTop = () => {
	const { marker, gap } = placement();

	expect(marker).toBeGreaterThanOrEqual(-1);
	expect(marker).toBeLessThanOrEqual(32);
	expect(gap).toBeGreaterThan(200);
};

it("reads an unread channel that a Space switch opens at the bottom", async () => {
	const { store, newest, switchToHq, unread } = await mountElsewhere();

	await switchToHq();
	expect(store.channel(DEV).messages().at(-1)?.rkey).toBe(newest.rkey);
	expect(unread()).toEqual({ hasUnread: false, mentions: 0 });

	const { marker, gap, height } = placement();

	expect(marker).toBeGreaterThan(32);
	expect(marker).toBeLessThan(height);
	expect(gap).toBeLessThanOrEqual(1);
});

it("keeps a channel unread when a Space switch opens it scrolled up", async () => {
	const { store, cached, switchToHq, unread } = await mountElsewhere();
	const saved = cached[2];

	if (!saved) throw new Error("Seed changed");

	store.scrollPositions.set(DEV, { candidates: [{ key: saved.rkey, top: 0 }] });
	await switchToHq();
	expect(unread().hasUnread).toBe(true);
	expect(store.channel(DEV).unreadAfter()).toBe(cached.at(-1)?.rkey);
	expect(placement().gap).toBeGreaterThan(200);
});

it("opens at the marker when a Space switch brings many unreads", async () => {
	const { switchToHq, unread } = await mountElsewhere({ unread: 30 });

	await switchToHq();
	expectMarkerAtTop();
	expect(unread().hasUnread).toBe(false);
});

it("opens at the marker when more than a page arrived", async () => {
	const { store, cached, switchToHq } = await mountElsewhere({ unread: 90 });

	await switchToHq();
	expect(store.channel(DEV).unreadAfter()).toBe(cached.at(-1)?.rkey);
	expectMarkerAtTop();
});

it("opens at the marker when a visited channel missed messages", async () => {
	const { switchToHq, unread } = await mountElsewhere({
		unread: 30,
		visited: true,
	});

	await switchToHq();
	expectMarkerAtTop();
	expect(unread().hasUnread).toBe(false);
});

it.each([
	"cached",
	"uncached",
] as const)("opens a thread at the marker when its messages are %s", async (thread) => {
	const { switchToHq } = await mountElsewhere({ unread: 30, thread });

	await switchToHq();
	expectMarkerAtTop();
});
