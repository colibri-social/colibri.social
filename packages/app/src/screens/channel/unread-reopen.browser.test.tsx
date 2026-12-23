import "../../app.css";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { skeyOf } from "../../data/ids";
import {
	createMockSource,
	type MockSource,
	setLatency,
} from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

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

beforeEach(() => {
	originalPath = location.pathname + location.search;
});

afterEach(() => {
	stop?.();
	host?.remove();
	history.replaceState(null, "", originalPath);
});

const mount = async (
	options: { prepare?: (source: MockSource) => Promise<void> } = {},
) => {
	setLatency(0);
	history.replaceState(null, "", `/app/c/${HQ}`);

	const source = createMockSource({ live: false });

	await options.prepare?.(source);

	const [epoch] = createSignal<number | undefined>(1);

	const store = createDataStore(
		source,
		options.prepare ? { live: { epoch } } : {},
	);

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

	return { source, store, root: host };
};

const channelButton = (root: HTMLElement, name: string) => {
	return Array.from(root.querySelectorAll<HTMLElement>("button")).find(
		(element) => element.textContent?.trim().startsWith(name) ?? false,
	);
};

const divider = (root: HTMLElement) => {
	return Array.from(root.querySelectorAll<HTMLElement>("*")).find(
		(element) =>
			element.childElementCount === 0 &&
			/new messages/i.test(element.textContent ?? ""),
	);
};

const scroller = (root: HTMLElement) => {
	return root.querySelector<HTMLElement>("[data-message-list-scroller]");
};

const expectMarkerPlaced = (root: HTMLElement, element: HTMLElement) => {
	const list = scroller(root);

	if (!list) throw new Error("No message list");

	const box = list.getBoundingClientRect();
	const top = element.getBoundingClientRect().top - box.top;
	const gap = list.scrollHeight - list.scrollTop - list.clientHeight;

	expect(top).toBeGreaterThanOrEqual(0);
	expect(top).toBeLessThan(box.height);
	expect(top <= 32 || gap <= 1).toBe(true);
};

const chatOpen = () => {
	return location.pathname.endsWith("/general");
};

describe("unread marker", () => {
	it("opens at the marker again after new messages arrive while away", async () => {
		const { source, root } = await mount();
		const space = source.world.spaces.find((entry) => entry.did === HQ);

		const general = space?.channels.find(
			(entry) => skeyOf(entry.view.space) === "general",
		);

		const author = space?.members.find(
			(member) => member.actor.did !== source.world.viewerDid,
		)?.actor.did;

		if (!general || !author) throw new Error("Seed changed");

		await until(() => !!channelButton(root, "general"));
		await wait(300);
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!divider(root));
		await wait(600);

		const opened = scroller(root);

		if (!opened) throw new Error("No message list");

		opened.scrollTop = opened.scrollHeight;
		await wait(300);

		history.back();
		await until(() => !chatOpen());
		await wait(600);

		const arrived = source.simulateMessage({
			author,
			channel: general.view.space,
			text: "Fresh news from while you were away",
		});

		for (let index = 0; index < 15; index++) {
			source.simulateMessage({
				author,
				channel: general.view.space,
				text: `Follow-up number ${index + 1}`,
			});
		}

		await wait(100);

		channelButton(root, "general")?.click();
		await until(() => chatOpen());
		await until(() => !!divider(root));
		await wait(300);

		const marker = divider(root);

		expect(marker).toBeTruthy();

		const fresh = Array.from(
			root.querySelectorAll<HTMLElement>("[data-message-content] *"),
		).find(
			(element) =>
				element.childElementCount === 0 && element.textContent === arrived.text,
		);

		expect(fresh).toBeTruthy();

		const markerTop = marker?.getBoundingClientRect().top ?? 0;
		const freshTop = fresh?.getBoundingClientRect().top ?? 0;

		expect(freshTop).toBeGreaterThan(markerTop);
		expect(freshTop - markerTop).toBeLessThan(200);

		const box = scroller(root)?.getBoundingClientRect();

		expect(markerTop).toBeGreaterThanOrEqual(box?.top ?? 0);
		expect(markerTop).toBeLessThan(box?.bottom ?? 0);
	});

	it("opens at the saved position again on mobile", async () => {
		const { root } = await mount();

		await until(() => !!channelButton(root, "general"));
		await wait(300);
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!divider(root));
		await wait(600);

		const opened = scroller(root);

		if (!opened) throw new Error("No message list");

		opened.scrollTop = opened.scrollHeight - opened.clientHeight - 700;
		await wait(500);

		const topRow = () => {
			const list = scroller(root);
			const listTop = list?.getBoundingClientRect().top ?? 0;

			const article = Array.from(
				list?.querySelectorAll<HTMLElement>("article[data-message-key]") ?? [],
			).find((entry) => entry.getBoundingClientRect().top >= listTop);

			return {
				key: article?.dataset.messageKey,
				top: (article?.getBoundingClientRect().top ?? 0) - listTop,
			};
		};

		const before = topRow();

		expect(before.key).toBeTruthy();
		history.back();
		await until(() => !chatOpen());
		await wait(600);
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!topRow().key);
		await wait(800);
		expect(topRow().key).toBe(before.key);
		expect(Math.abs(topRow().top - before.top)).toBeLessThanOrEqual(1);
	});

	it("opens a read channel at the bottom", async () => {
		const seed = createMockSource({ live: false });

		const generalRef = seed.world.spaces
			.find((entry) => entry.did === HQ)
			?.channels.find((entry) => skeyOf(entry.view.space) === "general")
			?.view.space;

		if (!generalRef) throw new Error("Seed changed");

		const { root } = await mount({
			prepare: (mock) => mock.markRead(generalRef),
		});

		await until(() => !!channelButton(root, "general"));
		await wait(300);
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!scroller(root));
		await wait(600);

		const element = scroller(root);

		if (!element) throw new Error("No message list");

		const gap = element.scrollHeight - element.scrollTop - element.clientHeight;

		expect(divider(root)).toBeFalsy();
		expect(gap).toBeLessThan(80);
	});

	it("opens at the marker when the channel loads after it opened", async () => {
		const seed = createMockSource({ live: false });

		const generalRef = seed.world.spaces
			.find((entry) => entry.did === HQ)
			?.channels.find((entry) => skeyOf(entry.view.space) === "general")
			?.view.space;

		if (!generalRef) throw new Error("Seed changed");

		const { root } = await mount({
			prepare: async (mock) => {
				await mock.markRead(generalRef);

				const author = mock.world.spaces
					.find((entry) => entry.did === HQ)
					?.members.find((member) => member.actor.did !== mock.world.viewerDid)
					?.actor.did;

				if (!author) throw new Error("Seed changed");

				for (let index = 0; index < 16; index++) {
					mock.simulateMessage({
						author,
						channel: generalRef,
						text: `Waiting message ${index + 1}`,
					});
				}
			},
		});

		await until(() => !!channelButton(root, "general"));
		await wait(300);
		setLatency(400);
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!divider(root));
		await wait(600);

		const marker = divider(root);

		expect(marker).toBeTruthy();

		if (marker) expectMarkerPlaced(root, marker);
	});

	it("opens a never-opened channel at the marker from the live tail", async () => {
		const seed = createMockSource({ live: false });

		const generalRef = seed.world.spaces
			.find((entry) => entry.did === HQ)
			?.channels.find((entry) => skeyOf(entry.view.space) === "general")
			?.view.space;

		if (!generalRef) throw new Error("Seed changed");

		const { source, root, store } = await mount({
			prepare: (mock) => mock.markRead(generalRef),
		});

		const author = source.world.spaces
			.find((entry) => entry.did === HQ)
			?.members.find((member) => member.actor.did !== source.world.viewerDid)
			?.actor.did;

		if (!author) throw new Error("Seed changed");

		await until(() => !!channelButton(root, "general"));
		await until(() => !!store.lastMessage(generalRef));
		await wait(300);

		const arrived = source.simulateMessage({
			author,
			channel: generalRef,
			text: "Live news for a channel you never opened",
		});

		channelButton(root, "general")?.click();
		await until(() => chatOpen());
		await until(() => !!divider(root));
		await wait(300);

		const marker = divider(root);

		const fresh = Array.from(
			root.querySelectorAll<HTMLElement>("[data-message-content] *"),
		).find(
			(element) =>
				element.childElementCount === 0 && element.textContent === arrived.text,
		);

		expect(fresh).toBeTruthy();

		const markerTop = marker?.getBoundingClientRect().top ?? 0;
		const freshTop = fresh?.getBoundingClientRect().top ?? 0;

		expect(freshTop).toBeGreaterThan(markerTop);
		expect(freshTop - markerTop).toBeLessThan(200);
	});

	it("opens at the bottom when another device read the channel while this one slept", async () => {
		const { source, store, root } = await mount({ prepare: async () => {} });

		const general = source.world.spaces
			.find((entry) => entry.did === HQ)
			?.channels.find((entry) => skeyOf(entry.view.space) === "general");

		if (!general) throw new Error("Seed changed");

		await until(() => !!channelButton(root, "general"));
		await wait(300);

		general.readCursor = source.world.messagesOf(general).at(-1)?.rkey;
		setLatency(400);
		store.catchUp();
		channelButton(root, "general")?.click();
		await until(() => chatOpen() && !!scroller(root));
		await wait(1500);

		const element = scroller(root);

		if (!element) throw new Error("No message list");

		const gap = element.scrollHeight - element.scrollTop - element.clientHeight;

		expect(divider(root)).toBeFalsy();
		expect(gap).toBeLessThan(80);
	});
});
