import type { LiveEvent, SpaceRef } from "@colibri-social/sdk";
import { setAppActive } from "@colibri-social/ui";
import { createSignal } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { skeyOf } from "./ids";
import { createMockSource, setLatency } from "./mock/source";
import { createDataStore, type DataStore } from "./store";

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 10));
	}
};

const settle = () => {
	return new Promise((resolve) => setTimeout(resolve, 100));
};

let opened: DataStore | undefined;

afterEach(() => {
	setAppActive(undefined);
	opened?.dispose();
	opened = undefined;
});

const setup = async () => {
	setLatency(0);
	setAppActive(true);

	const base = createMockSource({ live: false });
	const reads: (string | undefined)[] = [];
	const [epoch, setEpoch] = createSignal<number | undefined>(1);
	const live = { messages: true, epoch: setEpoch };
	const listeners = new Set<(event: LiveEvent) => void>();

	const store = createDataStore(
		{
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
		},
		{ live: { epoch } },
	);

	opened = store;

	await until(() => !!store.communities.value());

	const hq = store.communities
		.value()
		?.find((entry) => entry.handle.startsWith("hq."));

	if (!hq) throw new Error("Space missing");

	const space = store.space(hq);

	await until(() => !!space.channels.value());

	const ref = space.channelBySlug("general")?.space;

	if (!ref) throw new Error("channel missing");

	const channel = store.channel(ref);

	await until(() => channel.ready() && channel.confirmed());
	store.setViewing(ref);
	channel.markRead();
	channel.clearUnreadMarker();
	await settle();
	reads.length = 0;

	const author = channel
		.messages()
		.find((message) => message.author.did !== store.viewer.did)?.author.did;

	if (!author) throw new Error("author missing");

	const say = (text: string, from = author, imported?: true) => {
		return base.simulateMessage({
			author: from,
			channel: ref as SpaceRef,
			text,
			...(imported ? { imported } : {}),
		});
	};

	const emit = (event: LiveEvent) => {
		for (const listener of listeners) listener(event);
	};

	const last = channel.messages().at(-1)?.rkey;

	return { base, store, space, hq, channel, live, reads, say, emit, last };
};

describe("messages missed in the background", () => {
	it("marks the first one as unread and sends no read", async () => {
		const { space, channel, reads, say, last } = await setup();

		setAppActive(false);
		say("first");
		expect(channel.unreadAfter()).toBe(last);
		expect(space.unread("general").hasUnread).toBe(true);
		say("second");
		expect(channel.unreadAfter()).toBe(last);
		expect(reads).toEqual([]);

		setAppActive(true);
		channel.markRead();
		expect(channel.unreadAfter()).toBe(last);
		expect(space.unread("general").hasUnread).toBe(false);
	});

	it("adds no marker while the app is in front", async () => {
		const { channel, say } = await setup();

		say("on screen");
		expect(channel.unreadAfter()).toBeUndefined();
	});

	it("adds no marker for own and imported messages", async () => {
		const { store, channel, say } = await setup();

		setAppActive(false);
		say("mine", store.viewer.did);
		say("history", undefined, true);
		expect(channel.unreadAfter()).toBeUndefined();
	});

	it("marks messages that a catch-up brings in after the return", async () => {
		const { store, channel, live, say, last } = await setup();

		live.messages = false;
		setAppActive(false);

		const missed = say("missed while suspended");

		await settle();
		setAppActive(true);
		store.catchUp();

		await until(() =>
			channel.messages().some((message) => message.rkey === missed.rkey),
		);

		expect(channel.unreadAfter()).toBe(last);
	});

	it("adds no marker when a catch-up follows no absence", async () => {
		const { store, channel, live, say } = await setup();

		setAppActive(false);
		setAppActive(true);
		await settle();
		live.messages = false;

		const missed = say("missed while reconnecting");

		store.catchUp();

		await until(() =>
			channel.messages().some((message) => message.rkey === missed.rkey),
		);

		expect(channel.unreadAfter()).toBeUndefined();
	});

	it("keeps the marker of a reader who scrolled up", async () => {
		const { store, channel, say, last } = await setup();

		setAppActive(false);
		say("first");
		setAppActive(true);
		channel.markRead();

		store.scrollPositions.set(channel.channel, {
			candidates: [{ key: last ?? "", top: 0 }],
		});

		setAppActive(false);
		say("second");
		expect(channel.unreadAfter()).toBe(last);
	});

	it("follows a read from another device while away", async () => {
		const { channel, hq, say, emit } = await setup();

		setAppActive(false);

		const first = say("first");
		const second = say("second");

		emit({
			$type: "readCursorEvent",
			community: hq.did,
			cursors: [{ channel: "general", cursor: first.rkey }],
		});

		expect(channel.unreadAfter()).toBe(first.rkey);

		emit({
			$type: "readCursorEvent",
			community: hq.did,
			cursors: [{ channel: "general", cursor: second.rkey }],
		});

		expect(channel.unreadAfter()).toBeUndefined();
	});

	it("adds no marker for missed messages another device already read", async () => {
		const { base, store, channel, live, say } = await setup();

		live.messages = false;
		setAppActive(false);

		const missed = say("read on the phone");

		await base.markRead(channel.channel, missed.rkey);
		await settle();
		live.epoch(2);
		setAppActive(true);
		store.catchUp();

		await until(() =>
			channel.messages().some((message) => message.rkey === missed.rkey),
		);

		expect(channel.unreadAfter()).toBeUndefined();
	});

	it("clears a thread's marker when another device reads the thread", async () => {
		const { base, store, space, hq, channel, emit } = await setup();

		const dev = space.channelBySlug("dev");

		if (!dev) throw new Error("channel missing");

		await until(() => !!store.threadsOf(dev.space).value()?.length);

		const ref = store.threadsOf(dev.space).value()?.[0]?.space;

		if (!ref) throw new Error("thread missing");

		const thread = store.channel(ref);

		await until(() => thread.ready() && thread.confirmed());
		store.setViewing(ref);
		thread.markRead();
		thread.clearUnreadMarker();
		setAppActive(false);

		const author = channel
			.messages()
			.find((message) => message.author.did !== store.viewer.did)?.author.did;

		if (!author) throw new Error("author missing");

		const missed = base.simulateMessage({
			author,
			channel: ref,
			text: "in the thread",
		});

		expect(thread.unreadAfter()).toBeDefined();

		emit({
			$type: "readCursorEvent",
			community: hq.did,
			cursors: [{ channel: skeyOf(ref), cursor: missed.rkey }],
		});

		expect(thread.unreadAfter()).toBeUndefined();
	});
});
