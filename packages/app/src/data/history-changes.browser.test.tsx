import type { SpaceRef } from "@colibri-social/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import type { ListMessagesParams } from "./source";
import { createDataStore } from "./store";

type Store = ReturnType<typeof createDataStore>;

const stores: Store[] = [];

afterEach(() => {
	for (const store of stores.splice(0)) store.dispose();
});

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const settle = () => {
	return new Promise((resolve) => setTimeout(resolve, 100));
};

const setup = async (keep?: number) => {
	setLatency(0);

	const base = createMockSource({ live: false });
	const calls: ListMessagesParams[] = [];

	const source = {
		...base,
		listMessages: (params: ListMessagesParams) => {
			calls.push(params);

			return base.listMessages(params);
		},
	};

	const record = base.world.spaces
		.flatMap((space) => space.channels)
		.find(
			(entry) =>
				entry.view.type === "social.colibri.beta.channel.text" &&
				base.world.messagesOf(entry).length > 100,
		);

	if (!record) throw new Error("no channel with enough messages");

	if (keep !== undefined) {
		const list = base.world.messagesOf(record);

		list.splice(0, list.length - keep);
	}

	const store = createDataStore(source);

	stores.push(store);
	await until(() => !!store.communities.value());

	const channel: SpaceRef = record.view.space;
	const feed = store.channel(channel);

	await until(() => feed.ready() && feed.confirmed());

	const rkeys = () => {
		return feed.messages().map((message) => message.rkey);
	};

	const author = base.world.messagesOf(record)[0]?.author.did;

	if (!author) throw new Error("no author");

	const importAt = (keys: string[]) => {
		base.simulateImport({
			author,
			channel,
			messages: keys.map((rkey) => ({ rkey, text: `Imported ${rkey}` })),
		});
	};

	calls.length = 0;

	return { store, feed, channel, calls, rkeys, importAt };
};

const manyAfter = (rkey: string, count: number) => {
	return Array.from(
		{ length: count },
		(_, index) => `${rkey}${String(index).padStart(4, "0")}`,
	);
};

describe("imported history", () => {
	it("shows messages imported into the loaded part", async () => {
		const { store, feed, channel, rkeys, importAt } = await setup();

		store.setViewing(channel);

		const before = rkeys();
		const imported = `${before[1]}a`;
		const marker = feed.unreadAfter();

		importAt([imported]);
		await until(() => rkeys().includes(imported));

		expect(rkeys()).toEqual([
			...before.slice(0, 2),
			imported,
			...before.slice(2),
		]);

		expect(feed.unreadAfter()).toBe(marker);
		expect(feed.hasNewer()).toBe(false);
	});

	it("leaves messages older than the loaded part for paging", async () => {
		const { store, feed, channel, calls, rkeys, importAt } = await setup();

		store.setViewing(channel);
		expect(feed.hasOlder()).toBe(true);

		const before = rkeys();

		calls.length = 0;
		importAt(["2222222222222"]);
		await settle();

		expect(calls).toEqual([]);
		expect(rkeys()).toEqual(before);
	});

	it("waits until the channel is shown", async () => {
		const { store, channel, calls, rkeys, importAt } = await setup();
		const imported = `${rkeys()[1]}a`;

		importAt([imported]);
		await settle();
		expect(calls).toEqual([]);

		store.setViewing(channel);
		store.channel(channel);
		await until(() => rkeys().includes(imported));
	});

	it("fills a channel that has no messages", async () => {
		const { store, feed, channel, rkeys, importAt } = await setup(1);
		const only = rkeys()[0];

		store.setViewing(channel);

		const older = manyAfter("2222222222222", 90);

		importAt(older);
		await until(() => rkeys().length > 1);

		expect(rkeys().at(-1)).toBe(only);
		expect(feed.hasOlder()).toBe(true);

		feed.loadOlder();
		await until(() => rkeys().length === 91);
		expect(rkeys()).toEqual([...older, only]);
	});

	it("keeps a reader at the bottom on the newest messages", async () => {
		const { store, feed, channel, rkeys, importAt } = await setup(20);
		const before = rkeys();

		store.setViewing(channel);
		importAt(manyAfter(`${before[9]}`, 300));
		await until(() => feed.hasOlder());

		expect(feed.hasNewer()).toBe(false);
		expect(rkeys().slice(-10)).toEqual(before.slice(-10));

		while (feed.hasOlder()) {
			feed.loadOlder();
			await until(() => !feed.loadingOlder());
		}

		expect(rkeys()).toHaveLength(320);
	});

	it("keeps the place of a reader who scrolled up", async () => {
		const { store, feed, channel, rkeys, importAt } = await setup(20);
		const before = rkeys();

		store.setViewing(channel);

		store.scrollPositions.set(channel, {
			candidates: [{ key: `${before[2]}`, top: 0 }],
		});

		importAt(manyAfter(`${before[9]}`, 300));
		await until(() => feed.hasNewer());

		expect(rkeys()).toEqual(before.slice(0, 10));

		while (feed.hasNewer()) {
			feed.loadNewer();
			await until(() => !feed.loadingNewer());
		}

		expect(rkeys()).toHaveLength(320);
	});

	it("covers every range when imports keep arriving", async () => {
		const { store, channel, rkeys, importAt } = await setup();

		store.setViewing(channel);

		const before = rkeys();
		const imported = [1, 5, 9, 13].map((index) => `${before[index]}a`);

		for (const rkey of imported) importAt([rkey]);

		await until(() => imported.every((rkey) => rkeys().includes(rkey)));
		expect(new Set(rkeys()).size).toBe(rkeys().length);
	});
});
