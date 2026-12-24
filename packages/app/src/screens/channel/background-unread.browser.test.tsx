import "../../app.css";
import type { LiveEvent, SpaceRef } from "@colibri-social/sdk";
import { setAppActive } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const TEXT = "social.colibri.beta.channel.text";
const GENERAL = `at:space/${HQ}/${TEXT}/general` as SpaceRef;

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
	setAppActive(undefined);
	stop?.();
	host?.remove();
	history.replaceState(null, "", originalPath);
});

const mount = async () => {
	setLatency(0);
	setAppActive(true);
	history.replaceState(null, "", `/app/c/${HQ}/${TEXT}/general`);

	const base = createMockSource({ live: false });

	await base.markRead(GENERAL);

	const reads: (string | undefined)[] = [];
	const live = { messages: true };
	const listeners = new Set<(event: LiveEvent) => void>();

	const emit = (event: LiveEvent) => {
		for (const listener of listeners) listener(event);
	};

	const store = createDataStore({
		...base,
		subscribe: (listener) => {
			listeners.add(listener);

			return base.subscribe((event) => {
				if (live.messages || event.$type !== "messageEvent") listener(event);
			});
		},
		markRead: (channel, through) => {
			reads.push(through);

			return base.markRead(channel, through);
		},
	});

	host = document.createElement("div");
	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	const root = host;

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		root,
	);

	const scroller = () => {
		const element = root.querySelector<HTMLElement>(
			"[data-message-list-scroller]",
		);

		if (!element) throw new Error("No message list");

		return element;
	};

	await until(() => !!root.querySelector("article[data-message-key]"));
	await wait(1000);
	reads.length = 0;

	const author = store
		.channel(GENERAL)
		.messages()
		.find((message) => message.author.did !== store.viewer.did)?.author.did;

	if (!author) throw new Error("Seed changed");

	const say = (count: number) => {
		return Array.from({ length: count }, (_, index) =>
			base.simulateMessage({
				author,
				channel: GENERAL,
				text: `While you were away ${index + 1}`,
			}),
		);
	};

	const gap = () => {
		const element = scroller();

		return element.scrollHeight - element.scrollTop - element.clientHeight;
	};

	const markerTop = () => {
		const marker = root.querySelector<HTMLElement>("[data-new-messages]");

		if (!marker) return undefined;

		return (
			marker.getBoundingClientRect().top -
			scroller().getBoundingClientRect().top
		);
	};

	return { store, live, reads, scroller, say, gap, markerTop, emit };
};

const expectAtTop = (top: number | undefined) => {
	expect(top).toBeGreaterThanOrEqual(-1);
	expect(top).toBeLessThanOrEqual(32);
};

describe("an open channel in the background", () => {
	it("stops at the marker and is read after the return", async () => {
		const { reads, say, gap, markerTop } = await mount();

		expect(gap()).toBeLessThanOrEqual(2);
		setAppActive(false);

		for (let index = 0; index < 5; index++) {
			say(6);
			await wait(60);
		}

		await wait(300);
		expectAtTop(markerTop());
		expect(gap()).toBeGreaterThan(200);
		expect(reads).toEqual([]);

		setAppActive(true);
		await until(() => reads.length > 0);
		await wait(500);
		expectAtTop(markerTop());
		expect(gap()).toBeGreaterThan(200);
	});

	it("stays at the bottom while the missed messages fit", async () => {
		const { reads, say, gap, markerTop } = await mount();

		setAppActive(false);
		say(2);
		await wait(300);
		expect(markerTop()).toBeGreaterThan(32);
		expect(gap()).toBeLessThanOrEqual(2);
		expect(reads).toEqual([]);

		setAppActive(true);
		await until(() => reads.length > 0);
		await wait(500);
		expect(gap()).toBeLessThanOrEqual(2);
		say(1);
		await wait(500);
		expect(gap()).toBeLessThanOrEqual(2);
	});

	it("keeps your place when you left scrolled up", async () => {
		const { reads, scroller, say } = await mount();

		scroller().scrollTop -= 600;
		await wait(500);

		const before = scroller().scrollTop;

		setAppActive(false);
		say(20);
		await wait(300);
		setAppActive(true);
		await wait(500);
		expect(Math.abs(scroller().scrollTop - before)).toBeLessThanOrEqual(1);
		expect(reads).toEqual([]);
	});

	it("lands on the marker when a catch-up brings the messages", async () => {
		const { store, live, reads, say, gap, markerTop } = await mount();

		live.messages = false;
		setAppActive(false);

		const newest = say(30).at(-1);

		await wait(100);
		setAppActive(true);
		store.catchUp();
		await until(() => markerTop() !== undefined);
		await wait(500);
		expectAtTop(markerTop());
		expect(gap()).toBeGreaterThan(200);
		expect(reads.at(-1)).toBe(newest?.rkey);
	});

	it("returns to the bottom when another device reads the messages", async () => {
		const { store, say, gap, markerTop, emit } = await mount();

		setAppActive(false);

		const newest = say(30).at(-1);

		await wait(400);
		expectAtTop(markerTop());
		expect(gap()).toBeGreaterThan(200);

		emit({
			$type: "readCursorEvent",
			community: HQ,
			cursors: [{ channel: "general", cursor: newest?.rkey ?? "" }],
		});

		await wait(500);
		expect(markerTop()).toBeUndefined();
		expect(gap()).toBeLessThanOrEqual(2);
		setAppActive(true);
		await wait(400);
		expect(store.channel(GENERAL).unreadAfter()).toBeUndefined();
		expect(gap()).toBeLessThanOrEqual(2);
	});
});
