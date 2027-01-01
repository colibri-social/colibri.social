import "../../app.css";
import type { NotificationView, SpaceRef } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expectNoLayoutIssues } from "../../../../ui/src/foundations/layout-test";
import { skeyOf } from "../../data/ids";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { setVoiceSoundPlayer, voice } from "../../data/voice";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";
import { closeVoicePrompt, voicePrompt } from "../voice/voice-prompt";

const HQ = "did:plc:colibrihqspace2a4b6c8d";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

let stop: (() => void) | undefined;
let host: HTMLDivElement | undefined;
let originalPath = "/";
let pointerSeed = 900;

beforeEach(() => {
	originalPath = location.pathname + location.search;
});

afterEach(() => {
	voice.leave();
	closeVoicePrompt();
	stop?.();
	host?.remove();

	for (const dialog of document.body.querySelectorAll('[role="dialog"]')) {
		dialog.remove();
	}

	history.replaceState(null, "", originalPath);
});

const mount = async () => {
	setLatency(0);
	setVoiceSoundPlayer(() => {});
	history.replaceState(null, "", `/app/c/${HQ}`);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	host = document.createElement("div");
	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await until(() => !!loungeButton());

	const hq = source.world.spaces.find((space) => space.seed.key === "hq");

	const lounge = hq?.channels.find(
		(channel) => skeyOf(channel.view.space) === "lounge",
	)?.view.space as SpaceRef;

	return { root: host, source, store, lounge };
};

const ping = (channel: SpaceRef, id: string): NotificationView => {
	const now = new Date().toISOString();

	return {
		id,
		kind: "mention",
		author: { did: "did:plc:pingauthor", handle: "ping.test" },
		channel,
		community: HQ,
		indexedAt: now,
		message: {
			rkey: id,
			text: "Ping in the voice chat",
			attachments: [],
			reactions: [],
			labels: [],
			channel,
			author: { did: "did:plc:pingauthor", handle: "ping.test" },
			createdAt: now,
		},
	} as unknown as NotificationView;
};

const loungeMentions = () => {
	return loungeRow()?.querySelector("[data-channel-mentions]")?.textContent;
};

const textOf = (element: Element) => {
	return (
		element.getAttribute("aria-label") ?? element.textContent?.trim() ?? ""
	);
};

const buttonNamed = (scope: ParentNode, name: string) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(element) => textOf(element) === name,
	);
};

const dialogNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>('[role="dialog"]'),
	).find((element) => element.getAttribute("aria-label") === name);
};

const loungeRow = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>(
			'[data-pane-index="0"] [data-voice-row]',
		),
	).find(
		(row) => row.querySelector("[data-channel-name]")?.textContent === "Lounge",
	);
};

const loungeButton = () => {
	return (
		loungeRow()?.querySelector<HTMLElement>(
			"button:not([data-voice-participant] button)",
		) ?? undefined
	);
};

const hold = async (element: HTMLElement) => {
	const box = element.getBoundingClientRect();

	const init = {
		bubbles: true,
		pointerType: "touch",
		pointerId: ++pointerSeed,
		isPrimary: true,
		button: 0,
		clientX: box.left + Math.min(40, box.width / 2),
		clientY: box.top + box.height / 2,
	};

	element.dispatchEvent(new PointerEvent("pointerdown", init));
	await wait(500);
	element.dispatchEvent(new PointerEvent("pointerup", init));
	element.click();
};

const openMenu = async () => {
	await hold(loungeButton() as HTMLElement);
	await until(() => !!dialogNamed("Lounge options"));
	await wait(400);

	return dialogNamed("Lounge options") as HTMLElement;
};

const sectionsOf = (dialog: HTMLElement) => {
	return Array.from(dialog.querySelectorAll("section")).map((group) =>
		Array.from(group.querySelectorAll("button")).map((button) =>
			button.textContent?.trim(),
		),
	);
};

const topPane = (root: HTMLElement) => {
	return Array.from(
		root.querySelectorAll<HTMLElement>("[data-pane-index]"),
	).sort(
		(a, b) => Number(b.dataset.paneIndex) - Number(a.dataset.paneIndex),
	)[0] as HTMLElement;
};

describe("voice channel menu", () => {
	it("opens on hold with the voice entries and joins", async () => {
		await mount();

		const menu = await openMenu();

		expect(voicePrompt()).toBeUndefined();
		await expectNoLayoutIssues(menu);

		expect(sectionsOf(menu).slice(0, 3)).toEqual([
			["Join voice", "Open chat"],
			["Mark as read", "Mute channel", "Copy channel link"],
			["Duplicate", "Edit channel"],
		]);

		buttonNamed(menu, "Join voice")?.click();
		await until(() => voice.current() !== undefined);
		voice.collapse();
		await until(() => !dialogNamed("Lounge options"));
		await wait(300);

		const reopened = await openMenu();

		expect(buttonNamed(reopened, "Open call")).toBeDefined();
		expect(buttonNamed(reopened, "Join voice")).toBeUndefined();
		buttonNamed(reopened, "Open call")?.click();
		await until(() => voice.expanded());
	});

	it("shows a ping on the row and clears it with Mark as read", async () => {
		const { source, lounge } = await mount();

		source.emit({
			$type: "notificationEvent",
			notification: ping(lounge, "voice-ping-1"),
		});

		await until(() => loungeMentions() === "1");
		expect(loungeRow()?.dataset.unread).toBe("mentions");

		const menu = await openMenu();

		buttonNamed(menu, "Mark as read")?.click();
		await until(() => loungeMentions() === undefined);
		expect(loungeRow()?.dataset.unread).toBeUndefined();
	});

	it("leaves the row unlit for a message without a ping", async () => {
		const { source, store, lounge } = await mount();
		const { message } = ping(lounge, "voice-chat-1");

		source.emit({
			$type: "messageEvent",
			event: "create",
			channel: lounge,
			message,
		} as never);

		const hq = store.communities.value()?.find((entry) => entry.did === HQ);

		if (!hq) throw new Error("hq missing");

		await until(() => store.space(hq).unread("lounge").hasUnread);
		await wait(100);
		expect(loungeRow()?.dataset.unread).toBeUndefined();
		expect(loungeRow()?.querySelector("[data-unread-pill]")).toBeNull();
	});

	it("clears a voice channel ping with the category Mark as read", async () => {
		const { source, lounge } = await mount();

		source.emit({
			$type: "notificationEvent",
			notification: ping(lounge, "voice-ping-3"),
		});

		await until(() => loungeMentions() === "1");

		const header = Array.from(
			document.querySelectorAll<HTMLElement>(
				'[data-pane-index="0"] [data-category-toggle]',
			),
		).find((toggle) => toggle.textContent?.trim() === "Voice");

		await hold(header as HTMLElement);
		await until(() => !!dialogNamed("Voice options"));
		await wait(400);

		buttonNamed(
			dialogNamed("Voice options") as HTMLElement,
			"Mark as read",
		)?.click();

		await until(() => loungeMentions() === undefined);
	});

	it("mutes the voice channel from the menu", async () => {
		const { store, lounge } = await mount();
		const menu = await openMenu();

		buttonNamed(menu, "Mute channel")?.click();
		await until(() => store.isMuted(lounge));
		await until(() => !!loungeRow()?.hasAttribute("data-muted"));
		await wait(600);

		const reopened = await openMenu();

		await until(() => !!buttonNamed(reopened, "Unmute channel"));
	});

	it("shows the ping on the chat button in the voice drawer", async () => {
		const { source, lounge } = await mount();

		source.emit({
			$type: "notificationEvent",
			notification: ping(lounge, "voice-ping-2"),
		});

		await until(() => loungeMentions() === "1");
		loungeButton()?.click();
		await until(() => !!voicePrompt());
		await until(() => !!dialogNamed("Join Lounge"));

		const prompt = dialogNamed("Join Lounge") as HTMLElement;

		await until(
			() =>
				prompt.querySelector("[data-voice-chat-mentions]")?.textContent === "1",
		);

		expect(buttonNamed(prompt, "Open chat, 1 mention")).toBeDefined();
	});

	it("opens the voice chat as a page", async () => {
		const { root } = await mount();
		const menu = await openMenu();

		buttonNamed(menu, "Open chat")?.click();

		await until(() =>
			location.pathname.endsWith("/social.colibri.beta.channel.voice/lounge"),
		);

		await until(() => Number(topPane(root).dataset.paneIndex) === 1);
		expect(voice.current()).toBeUndefined();
	});

	it("opens channel settings from Edit channel", async () => {
		await mount();

		const menu = await openMenu();

		buttonNamed(menu, "Edit channel")?.click();

		await until(
			() => location.pathname === `/app/c/${HQ}/manage/channel/lounge`,
		);
	});

	it("does not start the menu from a participant row", async () => {
		await mount();

		await until(
			() =>
				(loungeRow()?.querySelectorAll("[data-voice-participant]").length ??
					0) > 0,
		);

		const person = loungeRow()?.querySelector<HTMLElement>(
			"[data-voice-participant] button, [data-voice-participant]",
		) as HTMLElement;

		const box = person.getBoundingClientRect();

		const init = {
			bubbles: true,
			pointerType: "touch",
			pointerId: ++pointerSeed,
			isPrimary: true,
			button: 0,
			clientX: box.left + box.width / 2,
			clientY: box.top + box.height / 2,
		};

		person.dispatchEvent(new PointerEvent("pointerdown", init));
		await wait(600);
		person.dispatchEvent(new PointerEvent("pointerup", init));
		expect(dialogNamed("Lounge options")).toBeUndefined();
	});
});
