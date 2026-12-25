import type { Agent } from "@atproto/api";
import { ColibriError, tidAt } from "@colibri-social/lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryStore } from "../store.js";
import { createFakeSession, json, xrpcError } from "../testing/fake-session.js";
import { FakeSocket } from "../testing/fake-socket.js";
import { ColibriClient, type ColibriClientOptions } from "./client.js";
import type { Message } from "./message.js";

const BOT = "did:plc:bot";
const ALICE = "did:plc:alice";
const HOME = "did:web:api.colibri.social";
const HQ = "did:plc:colibrihq";
const LOUNGE = "did:plc:lounge";
const GENERAL = `at:space/${HQ}/social.colibri.beta.channel.text/general`;
const PREFIX = "social.colibri.beta.sync.defs#";
const LIST = "social.colibri.beta.actor.listCommunities";
const CHANNELS = "social.colibri.beta.community.listChannels";
const MESSAGES = "social.colibri.beta.channel.listMessages";
const GET_CHANNEL = "social.colibri.beta.channel.getChannel";
const CREATE = "com.atproto.space.createRecord";
const GET_RECORD = "com.atproto.space.getRecord";
const PUT = "com.atproto.space.putRecord";
const LINK = "https://example.com/";
const OTHER_LINK = "https://example.org/";
const NOW = Date.parse("2026-12-07T12:00:00.000Z");

let sockets: FakeSocket[];

const profile = (did: string) => {
	return {
		did,
		handle: "someone.test",
		displayName: "Someone",
		isBot: false,
		syncBluesky: false,
	};
};

const channelView = (name: string, permissions: string[] = []) => {
	return {
		space: GENERAL,
		type: "social.colibri.beta.channel.text",
		name,
		viewer: { canRead: true, canPost: true, permissions },
	};
};

const messageView = (author: string, rkey: string, text: string) => {
	return {
		uri: `${GENERAL}/${author}/social.colibri.beta.message/${rkey}`,
		rkey,
		channel: GENERAL,
		author: profile(author),
		text,
		createdAt: new Date(NOW).toISOString(),
		attachments: [],
		reactions: [],
		labels: [],
	};
};

const setup = (options: Partial<ColibriClientOptions> = {}) => {
	const fake = createFakeSession(BOT);

	fake.on("com.atproto.server.getServiceAuth", json({ token: "token-1" }));
	fake.on(LIST, json({ communities: [{ did: HQ, managingApp: HOME }] }));
	fake.on(CHANNELS, json({ channels: [] }));
	fake.on(GET_CHANNEL, json({ channel: channelView("general") }));

	fake.on(CREATE, (call) => {
		const { rkey } = call.body as { rkey: string };

		return json({ uri: `${GENERAL}/${BOT}/x/${rkey}`, cid: "bafy" });
	});

	const client = new ColibriClient({
		agent: fake.session as unknown as Agent,
		fetch: async () => json({ nodes: [] }),
		...options,
	});

	return { fake, client };
};

const flush = () => {
	return vi.advanceTimersByTimeAsync(0);
};

const socket = () => {
	const found = sockets.at(-1);

	if (!found) throw new Error("no socket was created");

	return found;
};

const receive = (message: ReturnType<typeof messageView>) => {
	socket().receive({
		$type: `${PREFIX}messageEvent`,
		event: "create",
		channel: GENERAL,
		message,
	});
};

const connected = async (client: ColibriClient) => {
	const ready = client.connect();

	await flush();
	socket().open();
	await ready;
	await flush();
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
	sockets = [];

	vi.stubGlobal(
		"WebSocket",
		class extends FakeSocket {
			constructor(url: string, protocols: string[]) {
				super(url, protocols);
				sockets.push(this);
			}
		},
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("ColibriClient", () => {
	it("replies to a message through the live socket", async () => {
		const { fake, client } = setup();

		client.on("message", async (message) => {
			if (message.text === "!ping") await message.reply("Pong");
		});

		await connected(client);
		receive(messageView(ALICE, tidAt(NOW), "!ping"));
		await flush();

		const [created] = fake.callsTo(CREATE);
		const body = created?.body as { record: Record<string, unknown> };

		expect(body.record.text).toBe("Pong");
		expect(body.record.parent).toEqual({ did: ALICE, rkey: tidAt(NOW) });
		client.close();
	});

	it("drops its own messages unless ignoreSelf is off", async () => {
		const quiet = setup();
		const seen: string[] = [];

		quiet.client.on("message", (message) => {
			seen.push(message.text);
		});

		await connected(quiet.client);
		receive(messageView(BOT, tidAt(NOW), "mine"));
		await flush();
		quiet.client.close();

		const loud = setup({ ignoreSelf: false });

		loud.client.on("message", (message) => {
			seen.push(message.text);
		});

		await connected(loud.client);
		receive(messageView(BOT, tidAt(NOW + 1), "mine too"));
		await flush();
		loud.client.close();

		expect(seen).toEqual(["mine too"]);
	});

	it("catches up on messages sent while it was offline", async () => {
		const store = new MemoryStore();
		const missed = messageView(ALICE, tidAt(NOW - 60_000), "while away");
		const before = messageView(ALICE, tidAt(NOW - 600_000), "already seen");

		store.set(
			`colibri.catchup.v1:${BOT}`,
			JSON.stringify({ seenAt: NOW - 300_000, channels: {} }),
		);

		const { fake, client } = setup({ store });

		fake.on(
			CHANNELS,
			json({
				channels: [
					{
						space: GENERAL,
						type: "social.colibri.beta.channel.text",
						name: "general",
						viewer: {},
					},
				],
			}),
		);

		fake.on(MESSAGES, json({ messages: [missed, before] }));

		const seen: Message[] = [];

		client.on("message", (message) => {
			seen.push(message);
		});

		await connected(client);
		await flush();
		receive(missed);
		await flush();

		expect(seen.map((message) => [message.text, message.caughtUp])).toEqual([
			["while away", true],
		]);

		client.close();
	});

	it("starts watching a Space on request", async () => {
		const { fake, client } = setup({ watch: "none" });

		fake.on(
			LIST,
			json({
				communities: [
					{ did: HQ, managingApp: HOME },
					{ did: LOUNGE, managingApp: HOME },
				],
			}),
		);

		await connected(client);

		const lounge = client.space(LOUNGE);

		expect(lounge.watched).toBe(false);

		lounge.watch();
		await flush();

		expect(lounge.watched).toBe(true);
		expect(client.space(HQ).watched).toBe(false);

		lounge.unwatch();

		expect(lounge.watched).toBe(false);
		client.close();
	});

	it("sends handler failures to error listeners", async () => {
		const { client } = setup();
		const errors: unknown[] = [];
		const failure = new Error("boom");

		client.on("message", () => {
			throw failure;
		});

		client.on("error", (error) => {
			errors.push(error);
		});

		await connected(client);
		receive(messageView(ALICE, tidAt(NOW), "hello"));
		await flush();

		expect(errors).toEqual([failure]);
		client.close();
	});

	it("refuses to edit someone else's message", async () => {
		const { client } = setup();
		const message = client.channel(GENERAL).message(tidAt(NOW), ALICE);

		await expect(message.edit("changed")).rejects.toBeInstanceOf(ColibriError);

		client.close();
	});

	it("sends through the outbox and resolves with the new key", async () => {
		const { fake, client } = setup();
		const sent = client.channel(GENERAL).send("hello");

		await flush();

		const message = await sent;
		const [created] = fake.callsTo(CREATE);

		expect((created?.body as { rkey: string }).rkey).toBe(message.rkey);
		expect(client.outbox.entries()).toEqual([]);
		client.close();
	});

	it("sends and replies with suppressed link previews", async () => {
		const { fake, client } = setup();
		const channel = client.channel(GENERAL);
		const input = { text: LINK, suppressedEmbeds: [LINK] };

		const sent = Promise.all([
			channel.send(input),
			channel.message("3abc", ALICE).reply(input),
		]);

		await flush();
		await sent;

		const records = fake.callsTo(CREATE).map((call) => {
			return (call.body as { record: Record<string, unknown> }).record;
		});

		expect(records).toHaveLength(2);

		for (const record of records) {
			expect(record.suppressedEmbeds).toEqual([LINK]);
		}

		client.close();
	});

	it.each([
		{ name: "keeps", input: undefined, expected: [LINK] },
		{ name: "replaces", input: [OTHER_LINK], expected: [OTHER_LINK] },
		{ name: "clears", input: [], expected: undefined },
	])("$name suppressed link previews on edit", async ({ input, expected }) => {
		const { fake, client } = setup();

		fake.on(
			GET_RECORD,
			json({
				uri: "at://x",
				cid: "bafy",
				value: {
					text: "before",
					createdAt: new Date(NOW).toISOString(),
					suppressedEmbeds: [LINK],
				},
			}),
		);

		fake.on(PUT, json({ uri: "at://x", cid: "bafy" }));

		const edited = client
			.channel(GENERAL)
			.message("3abc")
			.edit({ text: "after", suppressedEmbeds: input });

		await flush();
		await edited;

		const [put] = fake.callsTo(PUT);
		const { record } = put?.body as { record: Record<string, unknown> };

		expect(record.text).toBe("after");
		expect(record.suppressedEmbeds).toEqual(expected);
		client.close();
	});

	it("rejects a send that fails for good and drops it from the outbox", async () => {
		const { fake, client } = setup();

		fake.on(CREATE, xrpcError(400, "InvalidRequest"));

		const sent = client
			.channel(GENERAL)
			.send("hello")
			.catch((error: unknown) => error);

		await flush();
		expect(await sent).toMatchObject({ code: "InvalidRequest" });
		expect(client.outbox.entries()).toEqual([]);
		client.close();
	});

	it("reacts with a reaction record on the author's message", async () => {
		const { fake, client } = setup();
		const reacted = client.channel(GENERAL).message("3abc", ALICE).react("👍");

		await flush();
		await reacted;

		const [created] = fake.callsTo(CREATE);
		const body = created?.body as { record: Record<string, unknown> };

		expect(body.record.emoji).toBe("👍");
		client.close();
	});

	it("kicks a member of a Space", async () => {
		const { fake, client } = setup();
		const KICK = "social.colibri.beta.community.kick";

		fake.on(KICK, json({}));
		await client.space(HQ).member(ALICE).kick("spam");

		expect(fake.callsTo(KICK)[0]?.body).toEqual({
			community: HQ,
			subject: ALICE,
			reason: "spam",
		});

		client.close();
	});

	it("bans a member and asks the AppView to hide their messages", async () => {
		const { fake, client } = setup();
		const BAN = "social.colibri.beta.community.ban";

		fake.on(BAN, json({}));

		await client.space(HQ).member(ALICE).ban(undefined, {
			hideMessages: "lastDay",
		});

		expect(fake.callsTo(BAN)[0]?.body).toEqual({
			community: HQ,
			subject: ALICE,
			hideMessages: "lastDay",
		});

		client.close();
	});

	it("resolves the channel name once before it emits a message", async () => {
		const { fake, client } = setup();
		const names: (string | undefined)[] = [];

		client.on("message", (message) => {
			names.push(message.channel.name);
		});

		await connected(client);
		receive(messageView(ALICE, tidAt(NOW), "one"));
		receive(messageView(ALICE, tidAt(NOW + 1), "two"));
		await flush();

		expect(names).toEqual(["general", "general"]);
		expect(fake.callsTo(GET_CHANNEL)).toHaveLength(1);
		client.close();
	});

	it("still emits a message when the channel lookup fails", async () => {
		const { fake, client } = setup();
		const seen: Message[] = [];

		fake.on(GET_CHANNEL, xrpcError(400, "ChannelNotFound"));

		client.on("message", (message) => {
			seen.push(message);
		});

		await connected(client);
		receive(messageView(ALICE, tidAt(NOW), "hello"));
		await flush();

		expect(seen.map((message) => message.channel.name)).toEqual([undefined]);
		client.close();
	});

	it("emits channel updates and deletions with the channel name", async () => {
		const { client } = setup();
		const events: string[] = [];

		client.on("channelUpdate", (channel) => {
			events.push(`update ${channel.name}`);
		});

		client.on("channelDelete", (channel) => {
			events.push(`delete ${channel.name}`);
		});

		await connected(client);

		socket().receive({
			$type: `${PREFIX}channelEvent`,
			event: "update",
			community: HQ,
			channel: channelView("lobby"),
		});

		socket().receive({
			$type: `${PREFIX}channelEvent`,
			event: "delete",
			community: HQ,
			space: GENERAL,
		});

		await flush();

		expect(events).toEqual(["update lobby", "delete lobby"]);
		expect(client.channel(GENERAL).name).toBeUndefined();
		client.close();
	});

	it("emits messageHidden for hidden labels from other accounts", async () => {
		const { client } = setup();
		const hidden: [string, boolean, string][] = [];

		client.on("messageHidden", ({ message, hidden: state, by }) => {
			hidden.push([message.rkey, state, by]);
		});

		await connected(client);

		for (const src of [ALICE, BOT]) {
			socket().receive({
				$type: `${PREFIX}labelEvent`,
				event: "create",
				space: GENERAL,
				subject: {
					did: ALICE,
					collection: "social.colibri.beta.message",
					rkey: "3abc",
				},
				val: "hidden",
				src,
			});
		}

		await flush();

		expect(hidden).toEqual([["3abc", true, ALICE]]);
		client.close();
	});

	it("checks permissions and refreshes them when the bot's roles change", async () => {
		const { fake, client } = setup();
		const channel = client.channel(GENERAL);

		await channel.fetch();

		expect(channel.can("label.apply")).toBe(false);

		fake.on(
			GET_CHANNEL,
			json({ channel: channelView("general", ["label.apply"]) }),
		);

		await connected(client);

		socket().receive({
			$type: `${PREFIX}memberEvent`,
			event: "update",
			community: HQ,
			member: {
				actor: profile(BOT),
				roles: ["mod"],
				joinedAt: new Date(NOW).toISOString(),
			},
		});

		await flush();

		expect(channel.can("label.apply")).toBe(true);
		client.close();
	});

	it("emits bans from the moderation log", async () => {
		const { client } = setup();
		const bans: [string, string, string | undefined][] = [];

		client.on("memberBan", ({ member, by, reason }) => {
			bans.push([member.did, by, reason]);
		});

		await connected(client);

		socket().receive({
			$type: `${PREFIX}moderationEvent`,
			community: HQ,
			entry: {
				rkey: "3kmod",
				action: "ban",
				subject: profile(ALICE),
				reason: "spam",
				createdBy: "did:plc:mod",
				createdAt: new Date(NOW).toISOString(),
			},
		});

		await flush();

		expect(bans).toEqual([[ALICE, "did:plc:mod", "spam"]]);
		client.close();
	});

	it("hides a message with a reason and bans its author", async () => {
		const { fake, client } = setup();
		const APPLY = "social.colibri.beta.community.applyLabel";
		const BAN = "social.colibri.beta.community.ban";

		fake.on(APPLY, (call) => {
			const { val } = call.body as { val: string };

			return json({
				label: { src: HQ, val, cts: new Date(NOW).toISOString() },
			});
		});

		fake.on(BAN, json({}));

		client.on("message", async (message) => {
			await message.hide({ reason: "spam" });
			await message.suppressEmbeds();
			await message.member.ban("spam", { hideMessages: "lastHour" });
		});

		await connected(client);
		receive(messageView(ALICE, tidAt(NOW), "buy now"));
		await flush();

		const labels = fake.callsTo(APPLY).map((call) => call.body);

		expect(labels).toMatchObject([
			{ val: "hidden", reason: "spam", subject: { did: ALICE } },
			{ val: "embeds-suppressed" },
		]);

		expect(fake.callsTo(BAN)[0]?.body).toEqual({
			community: HQ,
			subject: ALICE,
			reason: "spam",
			hideMessages: "lastHour",
		});

		client.close();
	});
});
