import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LIST_NODES_PATH, NodeDirectory } from "../nodes.js";
import { createFakeSession, json } from "../testing/fake-session.js";
import { FakeSocket } from "../testing/fake-socket.js";
import { Transport } from "../transport.js";
import {
	LiveConnection,
	type LiveConnectionOptions,
} from "./live-connection.js";
import { REBALANCE_MAX_MS } from "./rebalancer.js";
import type { LiveSocket } from "./types.js";

const VIEWER = "did:plc:viewer";
const HOME = "did:web:api.colibri.test";
const REMOTE = "did:web:other.example";
const HQ = "did:plc:colibrihq";
const LOUNGE = "did:plc:lounge";
const FAR = "did:plc:far";
const GENERAL = `at:space/${HQ}/social.colibri.beta.channel.text/general`;
const PREFIX = "social.colibri.beta.sync.defs#";
const LIST = "social.colibri.beta.actor.listCommunities";

const AT = "2026-12-07T00:00:00.000Z";

const profile = (did: string) => {
	return {
		did,
		handle: "someone.test",
		displayName: "Someone",
		isBot: false,
		syncBluesky: false,
	};
};

const ping = {
	uri: "at://did:plc:alice/social.colibri.beta.message/3kmsg",
	rkey: "3kmsg",
	channel: GENERAL,
	author: profile("did:plc:alice"),
	text: "!ping",
	createdAt: AT,
	attachments: [],
	reactions: [],
	labels: [],
};

let sockets: FakeSocket[];

const listing = (...communities: [string, string][]) => {
	return json({
		communities: communities.map(([did, managingApp]) => ({
			did,
			managingApp,
		})),
	});
};

const setup = (
	overrides: Partial<LiveConnectionOptions> = {},
	nodes: NodeDirectory | false = false,
) => {
	const fake = createFakeSession(VIEWER);

	fake.on("com.atproto.server.getServiceAuth", json({ token: "token-1" }));
	fake.on(LIST, listing([HQ, HOME]));

	const transport = new Transport({
		session: fake.session,
		appViewDid: HOME,
		nodes,
	});

	const start = () => {
		return new LiveConnection({
			transport,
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

	return { fake, start };
};

const flush = () => {
	return vi.advanceTimersByTimeAsync(0);
};

const home = () => {
	const socket = sockets.find((entry) =>
		entry.url.includes("api.colibri.test"),
	);

	if (!socket) throw new Error("no home socket was created");

	return socket;
};

const subscribed = (socket: FakeSocket) => {
	return socket.frames("subscribe").flatMap((frame) => {
		return (frame as { communities: string[] }).communities;
	});
};

beforeEach(() => {
	vi.useFakeTimers();
	sockets = [];
});

afterEach(() => {
	vi.useRealTimers();
});

describe("LiveConnection", () => {
	it("authenticates through the transport and opens the home AppView", async () => {
		const { fake, start } = setup();
		const live = start();

		await flush();

		const [auth] = fake.callsTo("com.atproto.server.getServiceAuth");

		expect(auth?.params.get("aud")).toBe(`${HOME}#colibri_appview`);
		expect(auth?.headers.get("atproto-proxy")).toBeNull();

		expect(home().url).toBe(
			"wss://api.colibri.test/xrpc/social.colibri.beta.sync.subscribeEvents",
		);

		live.close();
	});

	it("watches every Space the account belongs to", async () => {
		const { start } = setup();
		const live = start();

		await flush();
		home().open();
		await flush();

		expect(subscribed(home())).toEqual([HQ]);
		live.close();
	});

	it("watches only the listed Spaces", async () => {
		const { fake, start } = setup({ watch: [LOUNGE] });

		fake.on(LIST, listing([HQ, HOME], [LOUNGE, HOME]));

		const live = start();

		await flush();
		home().open();
		await flush();

		expect(subscribed(home())).toEqual([LOUNGE]);
		live.close();
	});

	it("lists nothing with watch set to none", async () => {
		const { fake, start } = setup({ watch: "none" });
		const live = start();

		await flush();
		home().open();
		await flush();

		expect(fake.callsTo(LIST)).toEqual([]);
		expect(home().frames("subscribe")).toEqual([]);
		live.close();
	});

	it("adds and drops Spaces at runtime", async () => {
		const { fake, start } = setup({ watch: "none" });

		fake.on(LIST, listing([HQ, HOME], [LOUNGE, HOME]));

		const live = start();

		await flush();
		home().open();
		await flush();

		live.watchSpace(LOUNGE);
		await flush();

		expect(live.watchedSpaces()).toEqual([LOUNGE]);
		expect(subscribed(home())).toContain(LOUNGE);

		live.unwatchSpace(LOUNGE);

		expect(live.watchedSpaces()).toEqual([]);
		live.close();
	});

	it("skips a Space dropped from the full scope", async () => {
		const { fake, start } = setup();

		fake.on(LIST, listing([HQ, HOME], [LOUNGE, HOME]));

		const live = start();

		await live.spacesListed();

		expect(live.watchedSpaces()).toEqual([HQ, LOUNGE]);

		live.unwatchSpace(HQ);

		expect(live.watchedSpaces()).toEqual([LOUNGE]);
		live.close();
	});

	it("follows the account into a Space it joins", async () => {
		const { fake, start } = setup();

		fake.on(LIST, listing([HQ, HOME]), listing([HQ, HOME], [LOUNGE, HOME]));

		const live = start();

		await flush();
		home().open();
		await flush();

		home().receive({
			$type: `${PREFIX}memberEvent`,
			event: "join",
			community: LOUNGE,
			member: { actor: profile(VIEWER), roles: [], joinedAt: AT },
		});

		await flush();

		expect(fake.callsTo(LIST)).toHaveLength(2);
		expect(subscribed(home())).toContain(LOUNGE);
		live.close();
	});

	it("opens a second socket for a Space another AppView manages", async () => {
		const { fake, start } = setup();

		fake.on(LIST, listing([HQ, HOME], [FAR, REMOTE]));

		const live = start();

		await flush();

		const remote = sockets.find((socket) =>
			socket.url.includes("other.example"),
		);

		expect(remote?.url).toBe(
			"wss://other.example/xrpc/social.colibri.beta.sync.subscribeEvents",
		);

		remote?.open();
		home().open();
		await flush();

		expect(remote && subscribed(remote)).toEqual([FAR]);
		expect(subscribed(home())).toEqual([HQ]);
		expect(live.managingApp(FAR)).toBe(REMOTE);
		live.close();
	});

	it("emits typed events next to its state", async () => {
		const { start } = setup();
		const live = start();
		const statuses: string[] = [];
		const messages: unknown[] = [];

		live.on("status", (status) => statuses.push(status));
		live.on("message", (event) => messages.push(event));

		await flush();
		home().open();

		home().receive({
			$type: `${PREFIX}messageEvent`,
			event: "create",
			channel: GENERAL,
			message: ping,
		});

		expect(statuses).toEqual(["open"]);
		expect(messages).toEqual([{ channel: GENERAL, message: ping }]);

		live.close();
	});
});

describe("LiveConnection with several nodes", () => {
	const LATENCY: Record<string, number> = { near: 10, distant: 100 };

	const cluster = () => {
		const listed = new Set(Object.keys(LATENCY));

		const request = vi.fn(async (input: string | URL | Request) => {
			const url = new URL(String(input));

			if (url.pathname === LIST_NODES_PATH) {
				return json({
					nodes: [...listed].map((id) => ({
						id,
						region: "eu",
						roles: ["live"],
						endpoint: `https://${id}.nodes.test`,
						probeUrl: `https://${id}.nodes.test/health`,
					})),
				});
			}

			const delay = LATENCY[url.host.split(".")[0] ?? ""];

			await new Promise((resolve) => setTimeout(resolve, delay));

			return json({});
		});

		const nodes = new NodeDirectory({
			mainUrl: "https://api.colibri.test",
			fetch: request,
			storage: null,
		});

		return { listed, nodes, request };
	};

	const latest = () => {
		const socket = sockets.at(-1);

		if (!socket) throw new Error("no socket was created");

		return socket;
	};

	it("returns to the fastest node after it restarts", async () => {
		const { listed, nodes, request } = cluster();
		const { start } = setup({ watch: "none" }, nodes);

		await vi.advanceTimersByTimeAsync(1_000);

		const live = start();

		await flush();
		latest().open();
		expect(live.host()).toContain("near.nodes.test");

		listed.delete("near");

		latest().receive({
			$type: `${PREFIX}drainNotice`,
			deadline: new Date(Date.now() + 120 * 60_000).toISOString(),
		});

		await vi.advanceTimersByTimeAsync(1_000);
		latest().open();
		expect(live.host()).toContain("distant.nodes.test");
		expect(nodes.endpointFor("live")).toBe("https://distant.nodes.test");

		listed.add("near");

		const answering = setInterval(() => {
			latest().receive({ $type: `${PREFIX}writeState`, mode: "normal" });
		}, 1_000);

		await vi.advanceTimersByTimeAsync(REBALANCE_MAX_MS);
		clearInterval(answering);
		latest().open();

		expect(sockets).toHaveLength(3);
		expect(live.host()).toContain("near.nodes.test");
		expect(live.status()).toBe("open");

		live.close();
		request.mockClear();
		await vi.advanceTimersByTimeAsync(REBALANCE_MAX_MS * 2);

		expect(request).not.toHaveBeenCalled();
	});
});
