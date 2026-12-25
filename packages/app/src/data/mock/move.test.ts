import type { ChannelView, MessageView, SpaceRef } from "@colibri-social/sdk";
import { MESSAGE_COLLECTION } from "@colibri-social/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { channelSlug } from "../ids";
import { createMockSource, setLatency } from "./source";

const NOW = Date.UTC(2026, 9, 10, 12, 0, 0);
const HQ = "did:plc:colibrihqspace2a4b6c8d";

beforeEach(() => setLatency(0));

const setup = async () => {
	const mock = createMockSource({ now: NOW, live: false });
	const channels = await mock.listChannels(HQ as never);

	const bySlug = (slug: string) => {
		return channels.find((entry) => channelSlug(entry) === slug) as ChannelView;
	};

	const dev = bySlug("dev");
	const general = bySlug("general");
	const threads = await mock.listThreads(dev.space);
	const spring = threads.find((thread) => thread.name === "Spring tuning");

	if (!spring) throw new Error("thread missing");

	const list = async (channel: SpaceRef) => {
		return (await mock.listMessages({ channel, limit: 100 })).items;
	};

	return { mock, dev, general, spring, list };
};

const subjects = (messages: MessageView[]) => {
	return messages.map((message) => ({
		did: message.author.did,
		collection: MESSAGE_COLLECTION,
		rkey: message.rkey,
	}));
};

describe("mock message moves", () => {
	it("moves messages into a thread in send order and back out", async () => {
		const { mock, dev, spring, list } = await setup();
		const anchor = (spring.anchor as { rkey: string }).rkey;

		const picked = (await list(dev.space))
			.filter((message) => message.rkey !== anchor)
			.slice(0, 2);

		const events: string[] = [];
		const detached: string[] = [];

		mock.subscribe((event) => {
			if (event.$type === "messageEvent") events.push(event.event);
			if (event.$type === "messagesMovedEvent") detached.push(...event.rkeys);
		});

		const result = await mock.moveMessages({
			source: dev.space,
			destination: spring.space,
			subjects: subjects(picked),
		});

		expect(result.count).toBe(2);

		const inThread = (await list(spring.space)).map((message) => message.rkey);

		expect(inThread).toEqual(expect.arrayContaining(picked.map((m) => m.rkey)));

		const ascending = [...inThread].reverse();

		expect(ascending.slice(-2)).toEqual(picked.map((m) => m.rkey).sort());

		const left = (await list(dev.space)).map((message) => message.rkey);

		for (const message of picked) expect(left).not.toContain(message.rkey);

		expect(events.filter((entry) => entry === "create")).toHaveLength(2);
		expect([...detached].sort()).toEqual(picked.map((m) => m.rkey).sort());

		await mock.moveMessages({
			source: spring.space,
			destination: dev.space,
			subjects: subjects(picked.slice(0, 1)),
		});

		const back = (await list(dev.space)).map((message) => message.rkey);

		expect(back).toContain(picked[0]?.rkey);
		expect([...back].sort().reverse()).toEqual(back);
	});

	it("moves a message on to another channel and back home", async () => {
		const { mock, dev, general, spring, list } = await setup();
		const anchor = (spring.anchor as { rkey: string }).rkey;
		const before = (await list(dev.space)).map((message) => message.rkey);
		const picked = before.find((rkey) => rkey !== anchor);

		const holds = async (channel: SpaceRef) => {
			return (await list(channel)).some((message) => message.rkey === picked);
		};

		const stops = [dev.space, spring.space, general.space, dev.space];

		for (const [index, destination] of stops.slice(1).entries()) {
			const source = stops[index] as SpaceRef;

			const moving = (await list(source)).filter(
				(message) => message.rkey === picked,
			);

			await mock.moveMessages({
				source,
				destination,
				subjects: subjects(moving),
			});

			expect(await holds(source)).toBe(false);
			expect(await holds(destination)).toBe(true);
		}

		const after = (await list(dev.space)).map((message) => message.rkey);

		expect(after).toEqual(before);
	});

	it("takes a thread along on every move of its message", async () => {
		const { mock, dev, general, spring, list } = await setup();
		const anchor = spring.anchor as { rkey: string };

		const move = async (source: SpaceRef, destination: SpaceRef) => {
			const moving = (await list(source)).filter(
				(message) => message.rkey === anchor.rkey,
			);

			await mock.moveMessages({
				source,
				destination,
				subjects: subjects(moving),
			});

			return mock.getThread(spring.space);
		};

		const away = await move(dev.space, general.space);

		expect(away.channel).toBe(general.space);
		expect(away.anchor).toEqual(spring.anchor);
		expect((await move(general.space, dev.space)).channel).toBe(dev.space);
	});

	it("leaves a thread that was moved on its own where it is", async () => {
		const { mock, dev, general, spring, list } = await setup();
		const anchor = spring.anchor as { rkey: string };

		const other = (await mock.listChannels(HQ as never)).find(
			(entry) =>
				entry.type === dev.type &&
				entry.space !== dev.space &&
				entry.space !== general.space,
		) as ChannelView;

		await mock.repoint({ thread: spring.space, channel: other.space });

		await mock.moveMessages({
			source: dev.space,
			destination: general.space,
			subjects: subjects(
				(await list(dev.space)).filter(
					(message) => message.rkey === anchor.rkey,
				),
			),
		});

		expect((await mock.getThread(spring.space)).channel).toBe(other.space);
	});

	it("points a ping at the place its message moved to", async () => {
		const { mock, dev, general, spring } = await setup();
		const { items } = await mock.listNotifications({ limit: 100 });

		const ping = items.find(
			(entry) =>
				!entry.thread &&
				!!entry.message &&
				(entry.channel === dev.space || entry.channel === general.space),
		);

		if (!ping?.message) throw new Error("Seed changed");

		const destination =
			ping.channel === dev.space ? general.space : spring.space;

		await mock.moveMessages({
			source: ping.channel,
			destination,
			subjects: subjects([ping.message]),
		});

		const after = (await mock.listNotifications({ limit: 100 })).items.find(
			(entry) => entry.id === ping.id,
		);

		if (destination === spring.space) {
			expect(after?.channel).toBe(dev.space);
			expect(after?.thread).toBe(spring.space);
			expect(after?.threadName).toBe("Spring tuning");
		} else {
			expect(after?.channel).toBe(general.space);
			expect(after?.thread).toBeUndefined();
		}
	});

	it("rejects empty, oversized and cross-Space moves", async () => {
		const { mock, dev, spring } = await setup();

		await expect(
			mock.moveMessages({
				source: dev.space,
				destination: spring.space,
				subjects: [],
			}),
		).rejects.toThrow();

		await expect(
			mock.moveMessages({
				source: dev.space,
				destination: dev.space,
				subjects: [
					{ did: HQ as never, collection: MESSAGE_COLLECTION, rkey: "x" },
				],
			}),
		).rejects.toThrow();
	});

	it("repoints a thread to another channel", async () => {
		const { mock, general, spring } = await setup();

		const moved = await mock.repoint({
			thread: spring.space,
			channel: general.space,
		});

		expect(moved.channel).toBe(general.space);

		const listed = await mock.listThreads(general.space);

		expect(listed.some((thread) => thread.space === spring.space)).toBe(true);

		await expect(
			mock.repoint({
				thread: spring.space,
				channel: general.space,
				anchor: { space: spring.channel, did: HQ as never, rkey: "nope" },
			}),
		).rejects.toThrow();
	});
});
