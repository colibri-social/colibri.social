import type { SpaceRef } from "@colibri-social/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import { createDataStore } from "./store";
import { threadSummary } from "./thread-summary";

let dispose: (() => void) | undefined;

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const setup = async () => {
	setLatency(0);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	dispose = store.dispose;

	await until(() => !!store.communities.value());

	const hq = store.communities
		.value()
		?.find((entry) => entry.handle.startsWith("hq."));

	if (!hq) throw new Error("hq missing");

	const space = store.space(hq);

	await until(() => !!space.channels.value());

	const record = source.world.spaces.find((entry) => entry.view.did === hq.did);
	const general = space.channelBySlug("general");

	const generalRecord = record?.channels.find(
		(entry) => entry.view.space === general?.space,
	);

	const thread = record?.threads.find((entry) => {
		const [previous, last] = entry.messages.slice(-2);

		return (
			previous &&
			last?.author.did !== source.world.viewerDid &&
			!entry.messages.some((message) => message.labels.length > 0)
		);
	});

	if (!generalRecord || !thread) throw new Error("fixture missing");

	const ref = generalRecord.view.space;

	const threads = store.threadsOf(thread.view.channel);

	const channelPreview = () => {
		return store.lastMessage(ref)?.rkey;
	};

	const threadPreview = () => {
		const view = threads
			.value()
			?.find((entry) => entry.space === thread.view.space);

		return (
			view && threadSummary(view, store.lastMessage(thread.view.space))?.rkey
		);
	};

	await until(() => !!channelPreview() && !!threadPreview());

	const lastTwo = (messages: readonly { rkey: string }[]) => {
		return messages.slice(-2).map((entry) => entry.rkey) as [string, string];
	};

	return {
		source,
		store,
		hq,
		ref,
		threadRef: thread.view.space as SpaceRef,
		channelPreview,
		threadPreview,
		inChannel: lastTwo(source.world.messagesOf(generalRecord)),
		inThread: lastTwo(thread.messages),
	};
};

afterEach(() => {
	dispose?.();
	dispose = undefined;
});

describe("previews of hidden messages", () => {
	it("moves the channel preview when its message is hidden and unhidden", async () => {
		const { source, store, ref, channelPreview, inChannel } = await setup();
		const [previous, last] = inChannel;

		await store.preferences.setClient({ hideModeratedMessages: true });
		expect(channelPreview()).toBe(last);

		await source.setHidden({ channel: ref, rkey: last, hidden: true });
		await until(() => channelPreview() === previous);

		await source.setHidden({ channel: ref, rkey: last, hidden: false });
		await until(() => channelPreview() === last);
	});

	it("moves the thread preview when its message is hidden and unhidden", async () => {
		const { source, store, threadRef, threadPreview, inThread } = await setup();
		const [previous, last] = inThread;

		await store.preferences.setClient({ hideModeratedMessages: true });
		expect(threadPreview()).toBe(last);

		await source.setHidden({ channel: threadRef, rkey: last, hidden: true });
		await until(() => threadPreview() === previous);

		await source.setHidden({ channel: threadRef, rkey: last, hidden: false });
		await until(() => threadPreview() === last);
	});

	it("follows the global and the per-Space setting", async () => {
		const context = await setup();
		const { source, store, hq, ref, threadRef } = context;
		const { channelPreview, threadPreview, inChannel, inThread } = context;

		await source.setHidden({ channel: ref, rkey: inChannel[1], hidden: true });

		await source.setHidden({
			channel: threadRef,
			rkey: inThread[1],
			hidden: true,
		});

		const shows = (index: 0 | 1) => {
			return until(
				() =>
					channelPreview() === inChannel[index] &&
					threadPreview() === inThread[index],
			);
		};

		await shows(1);
		await store.preferences.setClient({ hideModeratedMessages: true });
		await shows(0);
		await store.preferences.setSpaceModeration(hq.did, false);
		await shows(1);
		await store.preferences.setSpaceModeration(hq.did, undefined);
		await shows(0);
	});

	it("reloads only after the setting was saved", async () => {
		const context = await setup();
		const { source, store, hq, ref, channelPreview, inChannel } = context;
		const [previous, last] = inChannel;
		const load = source.listChannelSummaries;
		const loads: { community: string; saving: boolean }[] = [];

		await source.setHidden({ channel: ref, rkey: last, hidden: true });
		await new Promise((resolve) => setTimeout(resolve, 200));

		source.listChannelSummaries = (community) => {
			loads.push({ community, saving: store.preferences.saving() });

			return load(community);
		};

		await store.preferences.setClient({ hideModeratedMessages: true });
		await until(() => channelPreview() === previous);

		expect(new Set(loads.map((entry) => entry.community)).size).toBe(
			loads.length,
		);

		expect(loads).toContainEqual({ community: hq.did, saving: false });
		expect(loads.some((entry) => entry.saving)).toBe(false);
	});

	it("keeps the preview of an unsent message through a reload", async () => {
		const { source, store, ref, channelPreview } = await setup();
		const channel = store.channel(ref);
		const load = source.listChannelSummaries;
		let loads = 0;

		await until(() => channel.ready());

		source.sendMessage = () => new Promise(() => {});

		source.listChannelSummaries = async (community) => {
			const list = await load(community);

			loads += 1;

			return list;
		};

		void channel.send({ text: "still on its way" });
		await until(() => channel.pending().length === 1);

		const unsent = channel.pending()[0]?.rkey;

		expect(channelPreview()).toBe(unsent);

		await store.preferences.setClient({ hideModeratedMessages: true });
		await until(() => loads > 0);
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(channelPreview()).toBe(unsent);
	});
});
