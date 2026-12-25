import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	LIST_NODES_PATH,
	NodeDirectory,
	PARTIAL_REFRESH_AFTER_MS,
	REFRESH_AFTER_MS,
	STORAGE_KEY,
	socketOrigin,
} from "./nodes.js";

const MAIN = "https://spaces-api.colibri.test";

const memoryStorage = () => {
	const values = new Map<string, string>();

	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => {
			values.set(key, value);
		},
		values,
	};
};

const listing = [
	{
		id: "hel-1",
		region: "eu",
		roles: ["main", "api", "live", "voice"],
		endpoint: "https://hel-1.nodes.colibri.test",
		probeUrl: "https://hel-1.nodes.colibri.test/health",
	},
	{
		id: "us-1",
		region: "us",
		roles: ["api", "live"],
		endpoint: "https://us-1.nodes.colibri.test/",
		probeUrl: "https://us-1.nodes.colibri.test/health",
	},
	{
		id: "voice-1",
		region: "eu",
		roles: ["voice"],
		endpoint: "https://voice-1.nodes.colibri.test",
		probeUrl: "https://voice-1.nodes.colibri.test/health",
	},
	{
		id: "down-1",
		region: "eu",
		roles: ["api", "live"],
		endpoint: "https://down-1.nodes.colibri.test",
		probeUrl: "https://down-1.nodes.colibri.test/health",
	},
];

const fakeNetwork = (latency: Record<string, number>) => {
	const request = vi.fn(async (input: string | URL) => {
		const url = new URL(String(input));

		if (url.pathname === LIST_NODES_PATH) {
			return new Response(JSON.stringify({ nodes: listing }));
		}

		const delay = latency[url.host];

		if (delay === undefined) throw new TypeError("network error");

		await new Promise((resolve) => setTimeout(resolve, delay));

		return new Response("{}");
	});

	return {
		request: request as unknown as typeof fetch,
		now: () => Date.now(),
		calls: request,
	};
};

const settle = async <T>(work: Promise<T>): Promise<T> => {
	await vi.runAllTimersAsync();

	return work;
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("NodeDirectory", () => {
	it("measures every node and picks the fastest one for each role", async () => {
		const network = fakeNetwork({
			"hel-1.nodes.colibri.test": 40,
			"us-1.nodes.colibri.test": 12,
			"voice-1.nodes.colibri.test": 30,
		});

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage: memoryStorage(),
		});

		await settle(directory.refresh());

		expect(directory.nodes().map((node) => [node.id, node.rttMs])).toEqual([
			["us-1", 12],
			["voice-1", 30],
			["hel-1", 40],
			["down-1", null],
		]);

		expect(directory.endpointFor("live")).toBe(
			"https://us-1.nodes.colibri.test",
		);

		expect(directory.endpointFor("voice")).toBe(
			"https://voice-1.nodes.colibri.test",
		);

		expect(
			directory.endpointFor(
				"live",
				new Set(["https://us-1.nodes.colibri.test"]),
			),
		).toBe("https://hel-1.nodes.colibri.test");

		expect(
			directory.nodeAt("https://hel-1.nodes.colibri.test/xrpc/x")?.id,
		).toBe("hel-1");
	});

	it("sends the listing and every probe through the injected fetch", async () => {
		const globalFetch = vi.spyOn(globalThis, "fetch");

		const network = fakeNetwork({
			"hel-1.nodes.colibri.test": 5,
			"us-1.nodes.colibri.test": 9,
		});

		await settle(
			new NodeDirectory({
				mainUrl: MAIN,
				fetch: network.request,
				now: network.now,
				storage: null,
			}).refresh(),
		);

		const requested = network.calls.mock.calls.map(([url]) => String(url));

		expect(requested).toContain(`${MAIN}${LIST_NODES_PATH}`);

		for (const node of listing) {
			expect(requested).toContain(node.probeUrl);
		}

		expect(globalFetch).not.toHaveBeenCalled();

		globalFetch.mockRestore();
	});

	it("remembers the measurement for the next start", async () => {
		const storage = memoryStorage();

		const network = fakeNetwork({
			"hel-1.nodes.colibri.test": 5,
			"us-1.nodes.colibri.test": 9,
		});

		await settle(
			new NodeDirectory({
				mainUrl: MAIN,
				fetch: network.request,
				now: network.now,
				storage,
			}).refresh(),
		);

		const next = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage,
		});

		expect(next.endpointFor("live")).toBe("https://hel-1.nodes.colibri.test");
		expect(storage.values.has(STORAGE_KEY)).toBe(true);

		const other = new NodeDirectory({
			mainUrl: "https://other-appview.test",
			fetch: network.request,
			now: network.now,
			storage,
		});

		expect(other.nodes()).toEqual([]);
	});

	it("keeps each server's nodes under its own key and skips a fresh refresh", async () => {
		const storage = memoryStorage();
		const network = fakeNetwork({ "hel-1.nodes.colibri.test": 5 });
		const key = `${STORAGE_KEY}:https://market.test`;

		await settle(
			new NodeDirectory({
				mainUrl: MAIN,
				fetch: network.request,
				now: network.now,
				storage,
				storageKey: key,
			}).refresh(),
		);

		expect(storage.values.has(key)).toBe(true);
		expect(storage.values.has(STORAGE_KEY)).toBe(false);

		const calls = network.calls.mock.calls.length;

		const next = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage,
			storageKey: key,
		});

		await next.refreshIfStale();

		expect(network.calls.mock.calls.length).toBe(calls);
		expect(next.endpointFor("live")).toBe("https://hel-1.nodes.colibri.test");
	});

	it("falls back to nothing on an AppView without nodes", async () => {
		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: (async () =>
				new Response("", { status: 501 })) as unknown as typeof fetch,
			storage: null,
		});

		await settle(directory.refresh());

		expect(directory.nodes()).toEqual([]);
		expect(directory.endpointFor("live")).toBeNull();
	});

	it("measures again only once the last measurement is old", async () => {
		const network = fakeNetwork({ "hel-1.nodes.colibri.test": 5 });
		let clock = 0;

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: () => clock,
			storage: null,
		});

		await settle(directory.refresh());

		const listed = () => {
			return network.calls.mock.calls.filter(([url]) =>
				String(url).includes(LIST_NODES_PATH),
			).length;
		};

		await directory.refreshIfStale();
		expect(listed()).toBe(1);

		clock += REFRESH_AFTER_MS;
		await settle(directory.refreshIfStale());
		expect(listed()).toBe(2);
	});

	it("probes every node at the same time", async () => {
		const network = fakeNetwork({
			"hel-1.nodes.colibri.test": 400,
			"us-1.nodes.colibri.test": 400,
			"voice-1.nodes.colibri.test": 400,
		});

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage: null,
		});

		const startedAt = Date.now();

		await settle(directory.refresh());

		expect(Date.now() - startedAt).toBe(800);

		expect(directory.nodes().map((node) => node.rttMs)).toEqual([
			400,
			400,
			400,
			null,
		]);
	});

	it("keeps an unreachable node as a last resort and measures again soon", async () => {
		const network = fakeNetwork({ "hel-1.nodes.colibri.test": 5 });

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage: null,
		});

		await settle(directory.refresh());

		expect(directory.endpointFor("live")).toBe(
			"https://hel-1.nodes.colibri.test",
		);

		expect(
			directory.endpointFor(
				"live",
				new Set(["https://hel-1.nodes.colibri.test"]),
			),
		).toBe("https://down-1.nodes.colibri.test");

		const listed = () => {
			return network.calls.mock.calls.filter(([url]) =>
				String(url).includes(LIST_NODES_PATH),
			).length;
		};

		vi.advanceTimersByTime(PARTIAL_REFRESH_AFTER_MS);
		await settle(directory.refreshIfStale());

		expect(listed()).toBe(2);
	});

	it("keeps the last nodes when the listing fails", async () => {
		const network = fakeNetwork({ "hel-1.nodes.colibri.test": 5 });
		let failing = false;

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: ((input: string | URL) =>
				failing
					? Promise.resolve(new Response("", { status: 502 }))
					: network.request(input)) as typeof fetch,
			now: network.now,
			storage: null,
		});

		await settle(directory.refresh());
		failing = true;
		await settle(directory.refresh());

		expect(directory.endpointFor("live")).toBe(
			"https://hel-1.nodes.colibri.test",
		);
	});
});

describe("subscribe", () => {
	it("reports successful refreshes until the listener is removed", async () => {
		const network = fakeNetwork({ "hel-1.nodes.colibri.test": 20 });
		const listener = vi.fn();
		let online = false;

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: (input, init) => {
				return online
					? network.request(input, init)
					: Promise.reject(new TypeError("network error"));
			},
			storage: null,
		});

		const stop = directory.subscribe(listener);

		await settle(directory.refresh());
		expect(listener).not.toHaveBeenCalled();

		online = true;
		await settle(directory.refresh());
		expect(listener).toHaveBeenCalledTimes(1);

		stop();
		await settle(directory.refresh());
		expect(listener).toHaveBeenCalledTimes(1);
	});
});

describe("worthMoving", () => {
	it("moves only to a measured node that is clearly faster", async () => {
		const network = fakeNetwork({
			"hel-1.nodes.colibri.test": 40,
			"us-1.nodes.colibri.test": 12,
			"voice-1.nodes.colibri.test": 30,
		});

		const directory = new NodeDirectory({
			mainUrl: MAIN,
			fetch: network.request,
			now: network.now,
			storage: null,
		});

		await settle(directory.refresh());

		const hel = "wss://hel-1.nodes.colibri.test/xrpc/subscribe";
		const us = "wss://us-1.nodes.colibri.test/xrpc/subscribe";

		expect(directory.worthMoving(hel, "https://us-1.nodes.colibri.test")).toBe(
			true,
		);

		expect(directory.worthMoving(us, "https://hel-1.nodes.colibri.test")).toBe(
			false,
		);

		expect(directory.worthMoving(us, "https://us-1.nodes.colibri.test")).toBe(
			false,
		);

		expect(directory.worthMoving(us, "https://down-1.nodes.colibri.test")).toBe(
			false,
		);

		expect(
			directory.worthMoving(
				"wss://unknown.colibri.test/xrpc/subscribe",
				"https://hel-1.nodes.colibri.test",
			),
		).toBe(true);
	});
});

describe("socketOrigin", () => {
	it("turns a socket url into the http origin of its host", () => {
		expect(socketOrigin("wss://eu-1.colibri.test/xrpc/subscribe")).toBe(
			"https://eu-1.colibri.test",
		);
	});
});
