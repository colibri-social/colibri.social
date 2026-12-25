import {
	AUTH_SUBPROTOCOL,
	type ColibriError,
	EVENTS_LXM,
} from "@colibri-social/lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveEvent } from "../events.js";
import { FakeSocket } from "../testing/fake-socket.js";
import { ACTIVITY_RESEND_MS, createSocketConnection } from "./connection.js";
import { HANDOVER_TIMEOUT_MS } from "./handover.js";
import { SUSPECT_MS, socketUrl } from "./hosts.js";
import { HEARTBEAT_MS, PROBE_TIMEOUT_MS } from "./liveness.js";
import { UNREACHABLE_AFTER } from "./reconnect.js";
import type {
	LiveSocket,
	ServiceAuth,
	SocketConnectionOptions,
} from "./types.js";

const HOST = "https://api.colibri.social";
const SERVICE = "did:web:api.colibri.social#colibri_appview";
const COMMUNITY = "did:plc:colibrihqspace2a4b6c8d";
const GENERAL = `at:space/${COMMUNITY}/social.colibri.beta.channel.text/general`;

let sockets: FakeSocket[];

type GetServiceAuth = ServiceAuth;

let getServiceAuth: ReturnType<typeof vi.fn<GetServiceAuth>>;

const latest = () => {
	const socket = sockets.at(-1);

	if (!socket) throw new Error("no socket was created");

	return socket;
};

const flush = () => {
	return vi.advanceTimersByTimeAsync(0);
};

const start = (overrides: Partial<SocketConnectionOptions> = {}) => {
	return createSocketConnection({
		serviceAuth: getServiceAuth,
		appViewHost: HOST,
		serviceRef: SERVICE,
		environment: null,
		random: () => 0.5,
		createSocket: (url, protocols) => {
			const socket = new FakeSocket(url, protocols);

			sockets.push(socket);

			return socket as unknown as LiveSocket;
		},
		...overrides,
	});
};

beforeEach(() => {
	vi.useFakeTimers();
	sockets = [];

	getServiceAuth = vi.fn<GetServiceAuth>(async () => "token-1");
});

afterEach(() => {
	vi.useRealTimers();
});

describe("socketUrl", () => {
	it("maps https and bare hosts to wss and http to ws", () => {
		expect(socketUrl(HOST)).toBe(
			"wss://api.colibri.social/xrpc/social.colibri.beta.sync.subscribeEvents",
		);

		expect(socketUrl("api.colibri.social")).toBe(socketUrl(HOST));

		expect(socketUrl("http://127.0.0.1:3000")).toBe(
			"ws://127.0.0.1:3000/xrpc/social.colibri.beta.sync.subscribeEvents",
		);
	});
});

describe("createSocketConnection", () => {
	it("opens with a service-auth token in the subprotocol list", async () => {
		const live = start();

		expect(live.status()).toBe("connecting");
		await flush();

		expect(getServiceAuth).toHaveBeenCalledWith(
			expect.objectContaining({ aud: SERVICE, lxm: EVENTS_LXM }),
		);

		expect(latest().protocols).toEqual([AUTH_SUBPROTOCOL, "token-1"]);
		expect(latest().url).toBe(socketUrl(HOST));

		latest().open();
		expect(live.status()).toBe("open");
		live.close();
	});

	it("leaves the token expiry to the server clock", async () => {
		vi.setSystemTime(new Date("2020-01-01T00:00:00Z"));

		const live = start();

		await flush();

		const params = getServiceAuth.mock.calls[0]?.[0];

		expect(params).toEqual({ aud: SERVICE, lxm: EVENTS_LXM });
		live.close();
	});

	it("delivers decoded frames to every subscriber and isolates throwing ones", async () => {
		const live = start();

		await flush();
		latest().open();

		const received: LiveEvent[] = [];

		live.subscribe(() => {
			throw new Error("boom");
		});

		const stop = live.subscribe((event) => received.push(event));

		latest().receive({
			$type: "social.colibri.beta.sync.defs#typingEvent",
			did: "did:plc:alice",
			channel: GENERAL,
		});

		latest().receive({ $type: "social.colibri.beta.sync.defs#nonsense" });
		latest().emit("message", { data: "not json" });

		expect(received).toEqual([
			{
				$type: "typingEvent",
				did: "did:plc:alice",
				channel: GENERAL,
			},
		]);

		stop();

		latest().receive({
			$type: "social.colibri.beta.sync.defs#typingEvent",
			did: "did:plc:bob",
			channel: GENERAL,
		});

		expect(received).toHaveLength(1);
		live.close();
	});

	it("sends a heartbeat on every interval while open", async () => {
		const live = start();

		await flush();
		latest().open();

		for (let beat = 0; beat < 3; beat++) {
			await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
			latest().receive({ $type: "social.colibri.beta.sync.defs#ack" });
		}

		expect(latest().frames("heartbeat")).toHaveLength(3);
		expect(sockets).toHaveLength(1);
		expect(live.status()).toBe("open");
		live.close();
	});

	it("reconnects when a heartbeat goes unanswered while the app stays in view", async () => {
		const live = start();

		await flush();
		latest().open();

		await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
		expect(latest().frames("heartbeat")).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
		expect(live.status()).toBe("reconnecting");
		expect(sockets).toHaveLength(2);
		live.close();
	});

	it("tells a new socket which channel is in view", async () => {
		const live = start();

		await flush();
		latest().open();

		live.send({
			$type: "social.colibri.beta.sync.defs#viewChannel",
			channel: GENERAL,
		} as never);

		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();

		expect(latest().frames("viewChannel")).toEqual([
			{ $type: "social.colibri.beta.sync.defs#viewChannel", channel: GENERAL },
		]);

		live.send({ $type: "social.colibri.beta.sync.defs#viewChannel" } as never);
		latest().drop();
		await vi.advanceTimersByTimeAsync(2_000);
		latest().open();
		expect(latest().frames("viewChannel")).toEqual([]);
		live.close();
	});

	it("remembers the channel in view even when the socket is down", async () => {
		const live = start();

		await flush();

		expect(
			live.send({
				$type: "social.colibri.beta.sync.defs#viewChannel",
				channel: GENERAL,
			} as never),
		).toBe(false);

		latest().open();

		expect(latest().frames("viewChannel")).toEqual([
			{ $type: "social.colibri.beta.sync.defs#viewChannel", channel: GENERAL },
		]);

		live.close();
	});

	it("repeats recent activity to a new socket and lets old activity lapse", async () => {
		const live = start();

		await flush();
		latest().open();
		live.send({ $type: "social.colibri.beta.sync.defs#activity" } as never);

		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();

		expect(latest().frames("activity")).toEqual([
			{ $type: "social.colibri.beta.sync.defs#activity" },
		]);

		await vi.advanceTimersByTimeAsync(ACTIVITY_RESEND_MS);
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();
		expect(latest().frames("activity")).toEqual([]);
		live.close();
	});

	it("reconnects with exponential backoff after a drop", async () => {
		const live = start();

		await flush();
		latest().open();
		latest().drop();

		expect(live.status()).toBe("reconnecting");
		expect(sockets).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(999);
		expect(sockets).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(sockets).toHaveLength(2);

		latest().drop();
		await vi.advanceTimersByTimeAsync(1_999);
		expect(sockets).toHaveLength(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(sockets).toHaveLength(3);

		latest().open();
		expect(live.status()).toBe("open");

		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		expect(sockets).toHaveLength(4);
		live.close();
	});

	it("exposes when the next attempt is due and clears it on connect", async () => {
		const live = start();

		await flush();
		expect(live.retryAt()).toBeUndefined();
		latest().open();
		latest().drop();
		expect(live.retryAt()).toBe(Date.now() + 1_000);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(live.retryAt()).toBeUndefined();
		latest().drop();
		expect(live.retryAt()).toBe(Date.now() + 2_000);
		live.retry();
		expect(live.retryAt()).toBeUndefined();
		live.close();
	});

	it("caps the backoff at thirty seconds", async () => {
		const live = start();

		await flush();

		for (let i = 0; i < 8; i++) {
			latest().drop();
			await vi.advanceTimersByTimeAsync(30_000);
		}

		const before = sockets.length;

		latest().drop();
		await vi.advanceTimersByTimeAsync(29_999);
		expect(sockets).toHaveLength(before);
		await vi.advanceTimersByTimeAsync(1);
		expect(sockets).toHaveLength(before + 1);
		live.close();
	});

	it("reports unreachable when the first connection keeps failing, and recovers", async () => {
		const live = start();

		await flush();

		for (let i = 1; i < UNREACHABLE_AFTER; i++) {
			latest().drop();
			expect(live.status()).toBe("connecting");
			await vi.advanceTimersByTimeAsync(30_000);
		}

		latest().drop();
		expect(live.status()).toBe("unreachable");

		await vi.advanceTimersByTimeAsync(30_000);
		latest().open();
		expect(live.status()).toBe("open");
		live.close();
	});

	it("hands a rejected handshake to the auth layer", async () => {
		const failures: ColibriError[] = [];
		const live = start({ onAuthFailure: (error) => failures.push(error) });

		await flush();
		latest().drop(4401, "expired");

		expect(failures.map((error) => error.code)).toEqual(["AuthRequired"]);
		expect(failures[0]?.context).toMatchObject({ closeCode: 4401 });
		live.close();
	});

	it("hands a failed token fetch to the auth layer and retries", async () => {
		const failures: ColibriError[] = [];

		getServiceAuth.mockRejectedValueOnce(new TypeError("Failed to fetch"));

		const live = start({ onAuthFailure: (error) => failures.push(error) });

		await flush();

		expect(failures).toHaveLength(1);
		expect(sockets).toHaveLength(0);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(sockets).toHaveLength(1);
		live.close();
	});

	it("stops reconnecting once the session is dead", async () => {
		let dead = false;
		const live = start({ isSessionDead: () => dead });

		await flush();
		latest().open();
		dead = true;
		latest().drop(4401);

		await vi.advanceTimersByTimeAsync(60_000);
		expect(sockets).toHaveLength(1);
		live.close();
	});

	it("declares watched targets on open, replays them after a reconnect and withdraws them", async () => {
		const live = start();
		const release = live.watch({ communities: [COMMUNITY] });

		await flush();
		latest().open();

		expect(latest().frames("subscribe")).toEqual([
			{
				$type: "social.colibri.beta.sync.defs#subscribe",
				communities: [COMMUNITY],
				channels: [],
			},
		]);

		latest().receive({
			$type: "social.colibri.beta.sync.defs#subscribed",
			communities: [],
			channels: [],
		});

		expect([...live.denied().communities]).toEqual([COMMUNITY]);

		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();
		expect(latest().frames("subscribe")).toHaveLength(1);

		release();
		await flush();

		expect(latest().frames("unsubscribe")).toEqual([
			{
				$type: "social.colibri.beta.sync.defs#unsubscribe",
				communities: [COMMUNITY],
				channels: [],
			},
		]);

		live.close();
	});

	it("probes on wake and reconnects when the probe goes unanswered", async () => {
		let wake = () => {};

		const live = start({
			environment: {
				onWake: (next) => {
					wake = next;

					return () => {};
				},
			},
		});

		await flush();
		latest().open();
		vi.advanceTimersByTime(31_000);

		wake();
		expect(latest().frames("heartbeat").length).toBeGreaterThan(0);
		await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
		expect(live.status()).toBe("reconnecting");
		expect(sockets).toHaveLength(2);
		live.close();
	});

	it("keeps the socket when the probe is answered", async () => {
		let wake = () => {};

		const live = start({
			environment: {
				onWake: (next) => {
					wake = next;

					return () => {};
				},
			},
		});

		await flush();
		latest().open();

		wake();
		latest().receive({ $type: "social.colibri.beta.sync.defs#ack" });
		await vi.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
		expect(live.status()).toBe("open");
		expect(sockets).toHaveLength(1);
		live.close();
	});

	it("retries immediately on demand", async () => {
		const live = start();

		await flush();
		latest().drop();
		live.retry();
		await flush();
		expect(sockets).toHaveLength(2);
		live.close();
	});

	it("starts a new continuity epoch on every subscription and has none while down", async () => {
		const live = start();

		expect(live.epoch()).toBeUndefined();
		await flush();
		latest().open();

		const first = live.epoch();

		expect(first).toBeDefined();
		latest().drop();
		expect(live.epoch()).toBeUndefined();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();
		expect(live.epoch()).toBeDefined();
		expect(live.epoch()).not.toBe(first);
		live.close();
		expect(live.epoch()).toBeUndefined();
	});

	it("goes quiet after close", async () => {
		const live = start();

		await flush();
		latest().open();
		live.close();

		await vi.advanceTimersByTimeAsync(120_000);
		expect(sockets).toHaveLength(1);
		expect(latest().frames("heartbeat")).toHaveLength(0);
	});
});

describe("node handover", () => {
	const OTHER = "https://eu-2.nodes.colibri.test";

	const typing = (did: string) => {
		return {
			$type: "social.colibri.beta.sync.defs#typingEvent",
			did,
			channel: GENERAL,
		};
	};

	const subscribed = {
		$type: "social.colibri.beta.sync.defs#subscribed",
		communities: [COMMUNITY],
		channels: [],
	};

	it("tracks the node's write state", async () => {
		const live = start();

		await flush();
		latest().open();

		expect(live.writeMode()).toBe("normal");

		latest().receive({
			$type: "social.colibri.beta.sync.defs#writeState",
			mode: "queued",
		});

		expect(live.writeMode()).toBe("queued");

		latest().receive({
			$type: "social.colibri.beta.sync.defs#writeState",
			mode: "readOnly",
		});

		expect(live.writeMode()).toBe("readOnly");
		live.close();
	});

	it("keeps the rate limit table the node sends", async () => {
		const live = start();

		await flush();
		latest().open();

		expect(live.rateLimits()).toBeUndefined();

		latest().receive({
			$type: "social.colibri.beta.sync.defs#rateLimits",
			messages: [{ windowMs: 1000, channel: 5, space: 8, global: 10 }],
			reactions: [],
		});

		expect(live.rateLimits()).toEqual({
			messages: [{ windowMs: 1000, channel: 5, space: 8, global: 10 }],
			reactions: [],
		});

		live.close();
	});

	it("moves to another node on a drain notice and keeps events flowing until it's subscribed", async () => {
		const pickHost = vi.fn((avoid: ReadonlySet<string>) =>
			avoid.has(HOST) ? OTHER : HOST,
		);

		const live = start({ pickHost });
		const received: LiveEvent[] = [];

		live.subscribe((event) => received.push(event));
		live.watch({ communities: [COMMUNITY] });
		await flush();

		const first = latest();

		first.open();
		first.receive(subscribed);

		first.receive({
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(Date.now() + 60 * 60_000).toISOString(),
			reason: "update",
		});

		await flush();

		const second = latest();

		expect(second).not.toBe(first);
		expect(second.url).toBe(socketUrl(OTHER));
		expect(first.readyState).not.toBe(3);

		first.receive(typing("did:plc:before"));
		second.open();
		expect(second.frames("subscribe")).toHaveLength(1);

		first.receive(typing("did:plc:between"));
		second.receive(subscribed);

		expect(first.readyState).toBe(3);
		expect(live.status()).toBe("open");
		expect(live.drain()).toBeUndefined();
		expect(live.host()).toBe(socketUrl(OTHER));

		second.receive(typing("did:plc:after"));

		expect(received.map((event) => (event as { did?: string }).did)).toEqual([
			"did:plc:before",
			"did:plc:between",
			"did:plc:after",
		]);

		live.close();
	});

	it("warns about the restart when no other node can take the socket", async () => {
		const live = start({ pickHost: () => null });

		await flush();
		latest().open();

		const deadline = Date.now() + 20 * 60_000;

		latest().receive({
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(deadline).toISOString(),
			reason: "update",
		});

		await flush();

		expect(sockets).toHaveLength(1);
		expect(live.drain()).toMatchObject({ deadline, reason: "update" });
		live.close();
	});

	it("refreshes the nodes before warning about a restart", async () => {
		let known: string[] = [HOST];

		const refreshHosts = vi.fn(async () => {
			known = [HOST, OTHER];
		});

		const live = start({
			pickHost: (avoid) => known.find((host) => !avoid.has(host)) ?? null,
			refreshHosts,
		});

		await flush();

		const first = latest();

		first.open();

		first.receive({
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(Date.now() + 108 * 60_000).toISOString(),
			reason: "update",
		});

		expect(live.drain()).toBeUndefined();

		await flush();

		expect(refreshHosts).toHaveBeenCalledTimes(1);
		expect(latest()).not.toBe(first);
		expect(latest().url).toBe(socketUrl(OTHER));
		expect(live.drain()).toBeUndefined();
		live.close();
	});

	it("warns about the restart when a refresh finds no other node", async () => {
		const refreshHosts = vi.fn(async () => {});
		const live = start({ pickHost: () => null, refreshHosts });

		await flush();
		latest().open();

		const deadline = Date.now() + 20 * 60_000;

		latest().receive({
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(deadline).toISOString(),
			reason: "update",
		});

		await flush();

		expect(refreshHosts).toHaveBeenCalledTimes(1);
		expect(sockets).toHaveLength(1);
		expect(live.drain()).toMatchObject({ deadline, reason: "update" });
		live.close();
	});

	it("doesn't go back to a draining node when it reconnects", async () => {
		let others: string[] = [OTHER];

		const live = start({
			pickHost: (avoid) =>
				[HOST, ...others].find((host) => !avoid.has(host)) ?? null,
		});

		await flush();
		latest().open();
		others = [];

		latest().receive({
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(Date.now() + 60 * 60_000).toISOString(),
		});

		await flush();

		expect(live.drain()).toBeDefined();

		others = [OTHER];
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(latest().url).toBe(socketUrl(OTHER));
		live.close();
	});

	const drainNotice = () => {
		return {
			$type: "social.colibri.beta.sync.defs#drainNotice",
			deadline: new Date(Date.now() + 60 * 60_000).toISOString(),
			reason: "update",
		};
	};

	const otherWhenAvoiding = (avoid: ReadonlySet<string>) => {
		return avoid.has(HOST) ? OTHER : HOST;
	};

	it("leaves the draining node once the new one opens when it has nothing to subscribe to", async () => {
		start({ pickHost: otherWhenAvoiding });
		await flush();

		const first = latest();

		first.open();
		first.receive(drainNotice());
		await flush();

		const second = latest();

		expect(first.readyState).not.toBe(3);

		second.open();

		expect(second.frames("subscribe")).toHaveLength(0);
		expect(first.readyState).toBe(3);
	});

	it("leaves the draining node when the new one never confirms the subscriptions", async () => {
		const live = start({ pickHost: otherWhenAvoiding });

		live.watch({ communities: [COMMUNITY] });
		await flush();

		const first = latest();

		first.open();
		first.receive(subscribed);
		first.receive(drainNotice());
		await flush();

		const second = latest();

		second.open();
		await vi.advanceTimersByTimeAsync(HANDOVER_TIMEOUT_MS - 1);

		expect(first.readyState).not.toBe(3);

		await vi.advanceTimersByTimeAsync(1);

		expect(first.readyState).toBe(3);
		expect(live.host()).toBe(socketUrl(OTHER));
		live.close();
	});

	it("avoids a node that closes the socket for a restart", async () => {
		const live = start({
			pickHost: (avoid) =>
				[HOST, OTHER].find((host) => !avoid.has(host)) ?? null,
		});

		await flush();
		latest().open();
		latest().drop(1012, "node draining");
		await vi.advanceTimersByTimeAsync(1_000);

		expect(latest().url).toBe(socketUrl(OTHER));
		live.close();
	});

	it("moves to a faster node on request", async () => {
		const live = start();

		await flush();

		const first = latest();

		first.open();
		live.moveTo(OTHER);
		await flush();
		latest().open();
		latest().receive(subscribed);

		expect(first.readyState).toBe(3);
		expect(live.host()).toBe(socketUrl(OTHER));
		live.close();
	});

	it("returns to a drained node after the cooldown, long before the drain deadline", async () => {
		const live = start({
			pickHost: otherWhenAvoiding,
			worthMoving: () => true,
		});

		await flush();
		latest().open();
		latest().receive(drainNotice());
		await flush();

		live.rebalance();
		await flush();
		expect(sockets).toHaveLength(2);

		latest().open();
		live.rebalance();
		await flush();
		expect(sockets).toHaveLength(2);

		vi.setSystemTime(Date.now() + SUSPECT_MS);
		live.rebalance();
		await flush();
		latest().open();

		expect(sockets).toHaveLength(3);
		expect(live.host()).toBe(socketUrl(HOST));
		live.close();
	});

	it("doesn't rebalance while a handover is pending", async () => {
		const live = start({ pickHost: () => HOST, worthMoving: () => true });

		live.watch({ communities: [COMMUNITY] });
		await flush();
		latest().open();
		live.moveTo(OTHER);
		await flush();
		latest().open();
		live.rebalance();
		await flush();

		expect(sockets).toHaveLength(2);
		expect(live.host()).toBe(socketUrl(OTHER));
		live.close();
	});

	it("rebalances once the socket opens when asked while connecting", async () => {
		let best = HOST;

		const live = start({ pickHost: () => best, worthMoving: () => true });

		await flush();
		best = OTHER;
		live.rebalance();
		expect(sockets).toHaveLength(1);

		latest().open();
		await flush();

		expect(latest().url).toBe(socketUrl(OTHER));
		live.close();
	});

	it("moves off a node that stops answering heartbeats", async () => {
		const refreshHosts = vi.fn(async () => {});

		const live = start({
			pickHost: (avoid) =>
				[HOST, OTHER].find((host) => !avoid.has(host)) ?? null,
			refreshHosts,
		});

		await flush();
		latest().open();
		await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + PROBE_TIMEOUT_MS);

		expect(latest().url).toBe(socketUrl(HOST));
		expect(refreshHosts).not.toHaveBeenCalled();

		latest().open();
		await vi.advanceTimersByTimeAsync(HEARTBEAT_MS + PROBE_TIMEOUT_MS);

		expect(latest().url).toBe(socketUrl(OTHER));
		expect(refreshHosts).toHaveBeenCalledTimes(1);
		live.close();
	});

	it("moves off a node whose socket keeps dropping", async () => {
		const live = start({
			pickHost: (avoid) =>
				[HOST, OTHER].find((host) => !avoid.has(host)) ?? null,
		});

		await flush();
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(latest().url).toBe(socketUrl(HOST));

		latest().drop();
		await vi.advanceTimersByTimeAsync(2_000);

		expect(latest().url).toBe(socketUrl(OTHER));
		live.close();
	});

	it("forgets a node's failures once it sends a frame", async () => {
		const live = start({
			pickHost: (avoid) =>
				[HOST, OTHER].find((host) => !avoid.has(host)) ?? null,
		});

		await flush();
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();
		latest().receive(subscribed);
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);

		expect(latest().url).toBe(socketUrl(HOST));
		live.close();
	});

	it("doesn't blame the node when the token fetch fails", async () => {
		getServiceAuth.mockRejectedValue(new Error("pds down"));

		const pickHost = vi.fn((avoid: ReadonlySet<string>) =>
			avoid.has(HOST) ? OTHER : HOST,
		);

		const live = start({ pickHost });

		await vi.advanceTimersByTimeAsync(10_000);

		expect(pickHost.mock.calls.every(([avoid]) => avoid.size === 0)).toBe(true);

		live.close();
	});

	it("tries an avoided node again once the cooldown ends", async () => {
		const live = start({
			pickHost: (avoid) =>
				[HOST, OTHER].find((host) => !avoid.has(host)) ?? null,
		});

		await flush();
		latest().drop();
		await vi.advanceTimersByTimeAsync(1_000);
		latest().drop();
		await vi.advanceTimersByTimeAsync(2_000);

		expect(latest().url).toBe(socketUrl(OTHER));

		vi.setSystemTime(Date.now() + SUSPECT_MS);
		latest().drop();
		await vi.advanceTimersByTimeAsync(5_000);

		expect(latest().url).toBe(socketUrl(HOST));
		live.close();
	});
});

describe("state events", () => {
	it("reports status, epoch and denied targets as they change", async () => {
		const live = start();
		const statuses: string[] = [];
		const epochs: Array<number | undefined> = [];
		const denied: string[][] = [];

		live.on("status", (status) => statuses.push(status));
		live.on("epoch", (epoch) => epochs.push(epoch));
		live.on("denied", (sets) => denied.push([...sets.communities]));
		live.watch({ communities: [COMMUNITY] });

		await flush();
		latest().open();

		latest().receive({
			$type: "social.colibri.beta.sync.defs#subscribed",
			communities: [],
			channels: [],
		});

		latest().drop();

		expect(statuses).toEqual(["open", "reconnecting"]);
		expect(epochs).toEqual([1, undefined]);
		expect(denied.at(-1)).toEqual([COMMUNITY]);

		live.close();
	});

	it("stops reporting once a listener unsubscribes", async () => {
		const live = start();
		const statuses: string[] = [];
		const stop = live.on("status", (status) => statuses.push(status));

		stop();
		await flush();
		latest().open();

		expect(statuses).toEqual([]);

		live.close();
	});
});
