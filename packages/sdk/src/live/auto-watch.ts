import { classifyThrown, colibri, createLogger } from "@colibri-social/lib";
import type { LiveEvent } from "../events.js";
import type { Transport } from "../transport.js";
import type { LiveMesh } from "./mesh.js";

const log = createLogger("live");

/**
 * Which Spaces a live connection receives events from. Either every
 * Space the account belongs to, none, or the listed Space DIDs.
 */
export type WatchScope = "all" | "none" | readonly string[];

type AutoWatchOptions = {
	mesh: LiveMesh;
	transport: Transport;
	scope: WatchScope;
};

export type AutoWatch = {
	ready: Promise<void>;
	include: (community: string) => void;
	exclude: (community: string) => void;
	refresh: () => void;
	watching: () => string[];
	stop: () => void;
};

const changesMembership = (event: LiveEvent, self: string): boolean => {
	switch (event.$type) {
		case "communityEvent":
			return event.event !== "update";
		case "communityRemovedEvent":
			return true;
		case "memberJoinEvent":
			return event.member.actor.did === self;
		case "memberLeaveEvent":
			return event.subject === self;
		default:
			return false;
	}
};

export const startAutoWatch = (options: AutoWatchOptions): AutoWatch => {
	const { mesh, transport, scope } = options;
	const all = scope === "all";
	const included = new Set(typeof scope === "string" ? [] : scope);
	const excluded = new Set<string>();
	let routes: ReadonlyMap<string, string> | undefined;
	let release: (() => void) | undefined;
	let running: Promise<void> | undefined;
	let again = false;
	let failed = false;
	let stopped = false;
	let markReady: () => void = () => {};

	const ready = new Promise<void>((resolve) => {
		markReady = resolve;
	});

	const wanted = (community: string) => {
		return all ? !excluded.has(community) : included.has(community);
	};

	const active = () => {
		return all || included.size > 0;
	};

	const apply = () => {
		if (!routes || stopped) return;

		const communities = [...routes.keys()].filter(wanted);
		const previous = release;

		release = mesh.watch({ communities });
		previous?.();
	};

	const list = async () => {
		try {
			const listed = await transport.query(colibri.actor.listCommunities.main);
			const next = new Map<string, string>();

			for (const view of listed.communities) {
				if (view.managingApp) next.set(view.did, view.managingApp);
			}

			for (const entry of listed.unavailable ?? []) {
				next.set(entry.did, entry.managingApp);
			}

			if (stopped) return;

			routes = next;
			mesh.assign(next);
			apply();
			failed = false;
		} catch (err) {
			failed = true;

			log.warn("couldn't list the Spaces to watch", {
				code: classifyThrown(err).code,
			});
		} finally {
			markReady();
		}
	};

	const refresh = () => {
		if (!active()) return;

		if (running) {
			again = true;

			return;
		}

		running = list().finally(() => {
			running = undefined;

			if (again && !stopped) {
				again = false;
				refresh();
			}
		});
	};

	const stopEvents = mesh.subscribe((event) => {
		if (changesMembership(event, transport.did)) refresh();
	});

	const stopStatus = mesh.on("status", (status) => {
		if (status === "open" && failed) refresh();
	});

	refresh();

	if (!active()) markReady();

	return {
		ready,
		include: (community) => {
			excluded.delete(community);

			if (!all) included.add(community);

			if (routes?.has(community)) apply();
			else refresh();
		},
		exclude: (community) => {
			included.delete(community);

			if (all) excluded.add(community);

			apply();
		},
		refresh,
		watching: () => {
			return routes ? [...routes.keys()].filter(wanted) : [];
		},
		stop: () => {
			stopped = true;
			stopEvents();
			stopStatus();
			release?.();
		},
	};
};
