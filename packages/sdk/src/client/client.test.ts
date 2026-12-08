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
const CREATE = "com.atproto.space.createRecord";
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
		quiet.client.close();

		const loud = setup({ ignoreSelf: false });

		loud.client.on("message", (message) => {
			seen.push(message.text);
		});

		await connected(loud.client);
		receive(messageView(BOT, tidAt(NOW + 1), "mine too"));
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
});
