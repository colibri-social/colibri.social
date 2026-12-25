import { classifyThrown, createLogger } from "@colibri-social/lib";

const log = createLogger("nodes");

export const LIST_NODES_PATH = "/xrpc/social.colibri.beta.server.listNodes";

const PROBE_TIMEOUT_MS = 3_000;

const PROBE_ROUNDS = 2;

export const REFRESH_AFTER_MS = 10 * 60_000;

export const PARTIAL_REFRESH_AFTER_MS = 60_000;

const MOVE_MIN_GAIN = 0.7;

const NO_NODES_STATUSES = new Set([404, 501]);

export const STORAGE_KEY = "colibri.nodes.v1";

/**
 * The work a node takes on. A node can have several roles.
 */
export type NodeRole = "main" | "failover" | "api" | "live" | "voice";

/**
 * An AppView node, as `listNodes` returns it, with the latency measured to it.
 */
export type NetworkNode = {
	id: string;
	region: string;
	roles: string[];
	endpoint: string;
	probeUrl: string;
	/**
	 * Round-trip time in milliseconds, or `null` when the probe failed.
	 */
	rttMs: number | null;
};

export type NodeStorage = Pick<Storage, "getItem" | "setItem">;

/**
 * Options for `new NodeDirectory()`.
 */
export type NodeDirectoryOptions = {
	/**
	 * The AppView URL that answers `listNodes`.
	 */
	mainUrl: string;
	fetch?: typeof fetch;
	now?: () => number;
	/**
	 * Caches the node list. Defaults to `localStorage` in a browser. Pass `null`
	 * for no cache.
	 */
	storage?: NodeStorage | null;
	storageKey?: string;
};

type Stored = {
	at: number;
	main: string;
	nodes: NetworkNode[];
};

const originOf = (url: string): string => {
	return new URL(url).origin;
};

export const socketOrigin = (socket: string): string => {
	return new URL(socket.replace(/^ws/, "http")).origin;
};

const browserStorage = (): NodeStorage | null => {
	try {
		return typeof localStorage === "undefined" ? null : localStorage;
	} catch {
		return null;
	}
};

const parseNodes = (body: unknown): Omit<NetworkNode, "rttMs">[] => {
	const list = (body as { nodes?: unknown } | null)?.nodes;

	if (!Array.isArray(list)) {
		return [];
	}

	return list.flatMap((entry) => {
		const node = entry as Record<string, unknown>;

		if (
			typeof node.id !== "string" ||
			typeof node.endpoint !== "string" ||
			typeof node.probeUrl !== "string" ||
			!Array.isArray(node.roles)
		) {
			return [];
		}

		try {
			return [
				{
					id: node.id,
					region: typeof node.region === "string" ? node.region : "",
					roles: node.roles.filter(
						(role): role is string => typeof role === "string",
					),
					endpoint: originOf(node.endpoint),
					probeUrl: new URL(node.probeUrl).toString(),
				},
			];
		} catch {
			return [];
		}
	});
};

const byLatency = (nodes: readonly NetworkNode[]): NetworkNode[] => {
	return [...nodes].sort(
		(a, b) =>
			(a.rttMs ?? Number.POSITIVE_INFINITY) -
				(b.rttMs ?? Number.POSITIVE_INFINITY) || a.id.localeCompare(b.id),
	);
};

/**
 * Lists an AppView's nodes and measures the latency to each, so callers
 * can pick the closest node for a role.
 *
 * The list refreshes every 10 minutes, or every minute while a probe is
 * failing.
 */
export class NodeDirectory {
	private request: typeof fetch;
	private now: () => number;
	private storage: NodeStorage | null;
	private storageKey: string;
	private current: readonly NetworkNode[];
	private refreshedAt: number;
	private staleAfter: number;
	private refreshing: Promise<void> | null = null;
	private listeners = new Set<() => void>();

	/**
	 * The origin of the AppView's main URL.
	 */
	readonly main: string;

	constructor(options: NodeDirectoryOptions) {
		this.request = options.fetch ?? ((input, init) => fetch(input, init));
		this.now = options.now ?? Date.now;

		this.storage =
			options.storage === undefined ? browserStorage() : options.storage;

		this.main = originOf(options.mainUrl);
		this.storageKey = options.storageKey ?? STORAGE_KEY;

		const stored = this.load();

		this.current = stored?.nodes ?? [];
		this.refreshedAt = stored?.at ?? 0;

		this.staleAfter = stored?.nodes.some((node) => node.rttMs === null)
			? PARTIAL_REFRESH_AFTER_MS
			: REFRESH_AFTER_MS;
	}

	/**
	 * The known nodes, fastest first.
	 */
	nodes = (): readonly NetworkNode[] => {
		return this.current;
	};

	/**
	 * Fetches the node list and probes every node. Concurrent calls share one
	 * refresh.
	 */
	refresh = (): Promise<void> => {
		this.refreshing ??= this.list().finally(() => {
			this.refreshing = null;
		});

		return this.refreshing;
	};

	/**
	 * Refreshes when the list is older than its refresh interval.
	 */
	refreshIfStale = (): Promise<void> => {
		return this.now() - this.refreshedAt >= this.staleAfter
			? this.refresh()
			: Promise.resolve();
	};

	/**
	 * Calls `listener` after each refresh that updated the node list.
	 *
	 * @returns A function that removes the listener.
	 */
	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);

		return () => {
			this.listeners.delete(listener);
		};
	};

	/**
	 * Returns the endpoint of the fastest node with this role.
	 *
	 * @param avoid Endpoints to skip, such as nodes that just failed.
	 * @returns `null` when no node has the role.
	 */
	endpointFor = (
		role: NodeRole,
		avoid?: ReadonlySet<string>,
	): string | null => {
		const pick = this.current.find(
			(node) => node.roles.includes(role) && !avoid?.has(node.endpoint),
		);

		return pick?.endpoint ?? null;
	};

	/**
	 * Returns the node behind an endpoint or socket URL.
	 */
	nodeAt = (endpoint: string): NetworkNode | undefined => {
		const origin = originOf(endpoint);

		return this.current.find((node) => node.endpoint === origin);
	};

	/**
	 * Whether `candidate` is enough faster than `current` to justify moving a
	 * connection.
	 */
	worthMoving = (current: string, candidate: string): boolean => {
		const origin = socketOrigin(current);

		if (origin === originOf(candidate)) return false;

		const from = this.nodeAt(origin);
		const to = this.nodeAt(candidate);

		if (!to || to.rttMs === null) return false;
		if (!from || from.rttMs === null) return true;

		return to.rttMs < from.rttMs * MOVE_MIN_GAIN;
	};

	private notify = () => {
		for (const listener of [...this.listeners]) {
			try {
				listener();
			} catch (err) {
				log.error("a node listener threw", { code: classifyThrown(err).code });
			}
		}
	};

	private load = (): Stored | null => {
		try {
			const raw = this.storage?.getItem(this.storageKey);
			const parsed = raw ? (JSON.parse(raw) as Stored) : null;

			return parsed && parsed.main === this.main && Array.isArray(parsed.nodes)
				? parsed
				: null;
		} catch {
			return null;
		}
	};

	private probe = async (url: string): Promise<number | null> => {
		let best: number | null = null;

		for (let round = 0; round < PROBE_ROUNDS; round += 1) {
			const started = this.now();

			try {
				const response = await this.request(url, {
					cache: "no-store",
					signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
				});

				if (!response.ok) return null;

				const elapsed = this.now() - started;

				best = best === null ? elapsed : Math.min(best, elapsed);
			} catch (err) {
				log.debug("couldn't probe a node", { code: classifyThrown(err).code });

				return null;
			}
		}

		return best;
	};

	private save = () => {
		try {
			this.storage?.setItem(
				this.storageKey,
				JSON.stringify({
					at: this.refreshedAt,
					main: this.main,
					nodes: [...this.current],
				} satisfies Stored),
			);
		} catch {}
	};

	private list = async (): Promise<void> => {
		try {
			const response = await this.request(new URL(LIST_NODES_PATH, this.main), {
				signal: AbortSignal.timeout(PROBE_TIMEOUT_MS * 2),
			});

			if (!response.ok) {
				if (NO_NODES_STATUSES.has(response.status)) {
					this.current = [];
					this.refreshedAt = this.now();
					this.staleAfter = REFRESH_AFTER_MS;
					this.notify();
				}

				return;
			}

			const listed = parseNodes(await response.json());

			const measured = await Promise.all(
				listed.map(async (node) => {
					return { ...node, rttMs: await this.probe(node.probeUrl) };
				}),
			);

			const ordered = byLatency(measured);
			const partial = ordered.some((node) => node.rttMs === null);

			this.current = ordered;
			this.refreshedAt = this.now();
			this.staleAfter = partial ? PARTIAL_REFRESH_AFTER_MS : REFRESH_AFTER_MS;
			this.save();

			log.info("measured nodes", {
				nodes: ordered
					.map((node) => `${node.id}:${node.rttMs ?? "unreachable"}`)
					.join(","),
			});

			this.notify();
		} catch (err) {
			log.warn("couldn't list the nodes", { code: classifyThrown(err).code });
		}
	};
}
