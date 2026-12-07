import { classifyThrown, colibri, createLogger } from "@colibri-social/lib";
import type { LiveEvent } from "../events.js";
import type { Transport } from "../transport.js";
import type { LiveMesh } from "./mesh.js";

const log = createLogger("live");

export type WatchScope = "all" | "none" | readonly string[];

type AutoWatchOptions = {
	mesh: LiveMesh;
	transport: Transport;
	scope: WatchScope;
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

export const startAutoWatch = (options: AutoWatchOptions): (() => void) => {
	const { mesh, transport, scope } = options;

	if (scope === "none") return () => {};

	const wanted = scope === "all" ? null : new Set(scope);
	let release: (() => void) | undefined;
	let running: Promise<void> | undefined;
	let again = false;
	let failed = false;
	let stopped = false;

	const list = async () => {
		try {
			const listed = await transport.query(colibri.actor.listCommunities.main);
			const routes = new Map<string, string>();

			for (const view of listed.communities) {
				if (view.managingApp) routes.set(view.did, view.managingApp);
			}

			for (const entry of listed.unavailable ?? []) {
				routes.set(entry.did, entry.managingApp);
			}

			if (stopped) return;

			const communities = [...routes.keys()].filter(
				(did) => !wanted || wanted.has(did),
			);

			mesh.assign(routes);

			const previous = release;

			release = mesh.watch({ communities });
			previous?.();
			failed = false;
		} catch (err) {
			failed = true;

			log.warn("couldn't list the Spaces to watch", {
				code: classifyThrown(err).code,
			});
		}
	};

	const refresh = () => {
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

	return () => {
		stopped = true;
		stopEvents();
		stopStatus();
		release?.();
	};
};
