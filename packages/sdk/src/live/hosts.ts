import { classifyThrown, createLogger, EVENTS_PATH } from "@colibri-social/lib";

const log = createLogger("live");

const SUSPECT_AFTER = 2;
export const SUSPECT_MS = 2 * 60_000;
const HOST_REFRESH_THROTTLE_MS = 60_000;

export type HostTrackerOptions = {
	pickHost?: (avoid: ReadonlySet<string>) => string | null;
	refreshHosts?: () => Promise<void>;
};

export const socketUrl = (host: string): string => {
	const url = new URL(/^[a-z]+:\/\//i.test(host) ? host : `https://${host}`);

	url.protocol =
		url.protocol === "http:" || url.protocol === "ws:" ? "ws:" : "wss:";

	url.pathname = EVENTS_PATH;
	url.search = "";
	url.hash = "";

	return url.toString();
};

const httpOrigin = (url: string): string => {
	return new URL(url).origin.replace(/^ws/, "http");
};

export const createHostTracker = (options: HostTrackerOptions) => {
	const draining = new Map<string, number>();
	const hostFailures = new Map<string, number>();
	let hostsRefreshedAt = Number.NEGATIVE_INFINITY;

	const avoided = (): Set<string> => {
		const at = Date.now();

		for (const [url, until] of draining) {
			if (until <= at) draining.delete(url);
		}

		return new Set(draining.keys());
	};

	const pickAvoiding = () => {
		return options.pickHost?.(new Set([...avoided()].map(httpOrigin)));
	};

	const refreshSoon = () => {
		if (!options.refreshHosts) return;
		if (Date.now() - hostsRefreshedAt < HOST_REFRESH_THROTTLE_MS) return;

		hostsRefreshedAt = Date.now();

		void options.refreshHosts().catch((err) => {
			log.warn("couldn't refresh the nodes after a failure", {
				code: classifyThrown(err).code,
			});
		});
	};

	return {
		refreshSoon,
		next: (current: string): string => {
			const avoid = avoided();

			if (!avoid.has(current) && !options.pickHost) return current;

			const picked = pickAvoiding();

			return picked ? socketUrl(picked) : current;
		},
		alternative: (current: string): string | null => {
			const picked = pickAvoiding();

			return picked && socketUrl(picked) !== current ? picked : null;
		},
		noteFailure: (url: string) => {
			const count = (hostFailures.get(url) ?? 0) + 1;

			if (count < SUSPECT_AFTER) {
				hostFailures.set(url, count);

				return;
			}

			hostFailures.delete(url);
			draining.set(url, Date.now() + SUSPECT_MS);
			log.warn("avoiding an unresponsive node", { host: new URL(url).host });
			refreshSoon();
		},
		noteAlive: (url: string) => {
			hostFailures.delete(url);
		},
		markDraining: (url: string) => {
			const until = Date.now() + SUSPECT_MS;

			draining.set(url, Math.max(draining.get(url) ?? 0, until));
			refreshSoon();
		},
		drainUntil: (url: string, until: number) => {
			draining.set(url, Math.min(until, Date.now() + SUSPECT_MS));
		},
	};
};

export type HostTracker = ReturnType<typeof createHostTracker>;
