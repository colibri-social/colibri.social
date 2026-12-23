import { nextTid, tidAt } from "@colibri-social/lib";
import type {
	Did,
	LiveEvent,
	MessageView,
	SpaceRef,
} from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { describe, expect, it } from "vitest";
import { channelSlug, isVoiceChannel } from "./ids";
import type { CachedWindow, MessageCache } from "./message-cache";
import { createMockSource, type MockSource, setLatency } from "./mock/source";
import type { DataSource } from "./source";
import { createDataStore } from "./store";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const memoryCache = () => {
	const windows = new Map<SpaceRef, CachedWindow>();

	const cache: MessageCache = {
		recall: (space) => windows.get(space),
		read: async (space) => windows.get(space),
		offer: (space, messages, options) => {
			windows.set(space, {
				space,
				messages: [...messages],
				...options,
				ts: Date.now(),
			});
		},
		forget: (space) => {
			windows.delete(space);
		},
		forgetCommunity: () => {},
		flush: async () => {},
		clear: async () => {
			windows.clear();
		},
	};

	return { cache, windows };
};

const rkeysOf = (list: readonly MessageView[]) => {
	return list.map((message) => message.rkey);
};

const setup = async (
	wrap: (base: MockSource) => DataSource = (base) => base,
) => {
	setLatency(0);

	const base = createMockSource({ live: false });
	const { cache, windows } = memoryCache();
	const [epoch] = createSignal<number | undefined>(1);

	const store = createDataStore(wrap(base), {
		live: { epoch },
		cache,
	});

	await until(() => !!store.communities.value());

	const hq = store.communities
		.value()
		?.find((entry) => entry.handle.startsWith("hq."));

	if (!hq) throw new Error("hq missing");

	const space = store.space(hq);

	await until(() => !!space.channels.value());

	const text = (space.channels.value() ?? []).filter(
		(channel) => !isVoiceChannel(channel),
	);

	const target = text.find((channel) => channelSlug(channel) === "general");

	if (!target) throw new Error("general missing");

	const author = base.world.spaces
		.find((entry) => entry.did === hq.did)
		?.members.find((member) => member.actor.did !== base.world.viewerDid)?.actor
		.did as Did;

	return {
		base,
		store,
		windows,
		ref: target.space as SpaceRef,
		author,
	};
};

const placingSource = () => {
	const listeners = new Set<(event: LiveEvent) => void>();
	const views = new Map<string, MessageView>();
	let echoFirst: number | undefined;

	const echo = (text: string, placedAt: number) => {
		const view = views.get(text);

		if (!view) throw new Error(`${text} was never sent`);

		const message = { ...view, placement: tidAt(placedAt) };

		for (const listener of listeners) {
			listener({
				$type: "messageEvent",
				event: "create",
				channel: view.channel as SpaceRef,
				message,
			});
		}
	};

	const wrap = (base: MockSource): DataSource => {
		return {
			...base,
			subscribe: (listener) => {
				listeners.add(listener);

				return () => listeners.delete(listener);
			},
			sendMessage: async (input) => {
				const view = base.simulateMessage({
					author: base.world.viewerDid,
					channel: input.channel,
					rkey: input.rkey,
					text: input.text,
				});

				views.set(input.text, view);

				if (echoFirst !== undefined) echo(input.text, echoFirst);

				return view;
			},
		};
	};

	return {
		wrap,
		echo,
		echoBeforeResponse: (placedAt: number | undefined) => {
			echoFirst = placedAt;
		},
	};
};

const textsOf = (list: readonly MessageView[]) => {
	return list.map((message) => message.text);
};

describe("arrival order", () => {
	it("keeps a late arrival with an older TID below your confirmed send", async () => {
		const { base, store, windows, ref, author } = await setup();
		const feed = store.channel(ref);

		await until(() => feed.ready());

		const older = nextTid();

		await feed.send({ text: "Mine" });
		await until(() => feed.pending().length === 0);

		const mine = feed.messages().at(-1)?.rkey;

		expect(mine).toBeDefined();
		expect(older < (mine ?? "")).toBe(true);

		base.simulateMessage({ author, channel: ref, rkey: older, text: "Late" });
		await until(() => rkeysOf(feed.messages()).includes(older));

		expect(rkeysOf(feed.messages()).slice(-2)).toEqual([mine, older]);

		await feed.reload();
		await until(() => rkeysOf(feed.messages()).includes(older));

		expect(rkeysOf(feed.messages()).slice(-2)).toEqual([mine, older]);
		await until(() => !!windows.get(ref));

		expect(rkeysOf(windows.get(ref)?.messages ?? []).slice(-2)).toEqual([
			older,
			mine,
		]);

		store.dispose();
	});

	it("sorts imported history by rkey even after your confirmed send", async () => {
		const { base, store, ref, author } = await setup();
		const feed = store.channel(ref);

		await until(() => feed.ready());

		const older = nextTid();

		await feed.send({ text: "Mine" });
		await until(() => feed.pending().length === 0);

		const mine = feed.messages().at(-1)?.rkey;

		base.simulateMessage({
			author,
			channel: ref,
			rkey: older,
			text: "Imported",
			imported: true,
		});

		await until(() => rkeysOf(feed.messages()).includes(older));

		expect(rkeysOf(feed.messages()).slice(-2)).toEqual([older, mine]);
		store.dispose();
	});

	it("keeps rkey order for an older arrival without a send", async () => {
		const { base, store, ref, author } = await setup();
		const feed = store.channel(ref);

		await until(() => feed.ready());

		const older = nextTid();
		const newer = base.simulateMessage({ author, channel: ref, text: "First" });

		await until(() => rkeysOf(feed.messages()).includes(newer.rkey));
		base.simulateMessage({ author, channel: ref, rkey: older, text: "Late" });
		await until(() => rkeysOf(feed.messages()).includes(older));

		expect(rkeysOf(feed.messages()).slice(-2)).toEqual([older, newer.rkey]);
		store.dispose();
	});
});

describe("quick sends", () => {
	it("keeps two sends in order when the first is placed after the second's key", async () => {
		const placing = placingSource();
		const { store, ref } = await setup(placing.wrap);
		const feed = store.channel(ref);

		await until(() => feed.ready());

		const now = Date.now();

		await feed.send({ text: "One" });
		placing.echo("One", now + 5000);
		await feed.send({ text: "Two" });
		await until(() => feed.pending().length === 0);

		expect(textsOf(feed.messages()).slice(-2)).toEqual(["One", "Two"]);

		placing.echo("Two", now + 6000);

		expect(textsOf(feed.messages()).slice(-2)).toEqual(["One", "Two"]);
		expect(feed.messages().at(-1)?.placement).toBe(tidAt(now + 6000));
		store.dispose();
	});

	it("keeps the echoed placement when the send response comes later", async () => {
		const placing = placingSource();
		const { store, ref } = await setup(placing.wrap);
		const feed = store.channel(ref);

		await until(() => feed.ready());

		const now = Date.now();

		placing.echoBeforeResponse(now + 5000);
		await feed.send({ text: "One" });
		placing.echoBeforeResponse(now + 6000);
		await feed.send({ text: "Two" });
		await until(() => feed.pending().length === 0);

		expect(textsOf(feed.messages()).slice(-2)).toEqual(["One", "Two"]);

		expect(
			feed
				.messages()
				.slice(-2)
				.map((message) => message.placement),
		).toEqual([tidAt(now + 5000), tidAt(now + 6000)]);

		store.dispose();
	});
});
