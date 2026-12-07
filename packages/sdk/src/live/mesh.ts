import {
	type ClientFrame,
	createLogger,
	spaceAuthority,
	viewChannelFrame,
} from "@colibri-social/lib";
import type { LiveEvent } from "../events.js";
import { ACTIVITY_RESEND_MS } from "./connection.js";
import { createEventHub } from "./hub.js";
import type { SubscriptionSets, SubscriptionTarget } from "./ledger.js";
import type { LiveState, SocketConnection } from "./types.js";

const log = createLogger("live");

const FRAME_PREFIX = "social.colibri.beta.sync.defs#";

export type LiveMeshOptions = {
	home: SocketConnection;
	homeApp: string;
	connect: (managingApp: string) => SocketConnection | undefined;
};

export type LiveMesh = SocketConnection & {
	assign: (routes: ReadonlyMap<string, string>) => void;
	managingApp: (community: string | undefined) => string;
};

type Remote = {
	connection: SocketConnection;
	pieces: number;
	stop: () => void;
};

type DerivedKey = "epoch" | "granted" | "denied";

const DERIVED: readonly DerivedKey[] = ["epoch", "granted", "denied"];

type Watch = {
	target: SubscriptionTarget;
	releases: (() => void)[];
};

const frameName = (frame: ClientFrame): string => {
	return ((frame as { $type?: string }).$type ?? "").slice(FRAME_PREFIX.length);
};

const frameSpace = (frame: ClientFrame): string | undefined => {
	const { channel, space } = frame as { channel?: unknown; space?: unknown };
	const ref = typeof channel === "string" ? channel : space;

	return typeof ref === "string" ? spaceAuthority(ref) : undefined;
};

const union = (sets: readonly SubscriptionSets[]): SubscriptionSets => {
	return {
		communities: new Set(sets.flatMap((set) => [...set.communities])),
		channels: new Set(sets.flatMap((set) => [...set.channels])),
	};
};

export const createLiveMesh = (options: LiveMeshOptions): LiveMesh => {
	const { home, homeApp } = options;
	const hub = createEventHub();
	const remotes = new Map<string, Remote>();
	const watches = new Set<Watch>();
	const lastEpoch = new Map<SocketConnection, number>();
	const derivedListeners = new Set<(key: DerivedKey) => void>();
	let connections: SocketConnection[] = [home];
	let routes: ReadonlyMap<string, string> = new Map();
	let retired = 0;
	let viewingOn: SocketConnection | undefined;
	let viewing: ClientFrame | undefined;
	let active: { frame: ClientFrame; at: number } | undefined;
	let closed = false;

	const dispatch = (event: LiveEvent) => {
		hub.dispatch(event);
	};

	const notifyDerived = (key: DerivedKey) => {
		for (const listener of [...derivedListeners]) listener(key);
	};

	const watchDerived = (connection: SocketConnection) => {
		const stops = DERIVED.map((key) =>
			connection.on(key, () => notifyDerived(key)),
		);

		return () => {
			for (const stop of stops) stop();
		};
	};

	home.subscribe(dispatch);
	watchDerived(home);

	const appFor = (community: string | undefined): string => {
		const app = community ? routes.get(community) : undefined;

		return app && app !== homeApp ? app : homeApp;
	};

	const publish = () => {
		connections = [
			home,
			...[...remotes.values()].map((remote) => remote.connection),
		];

		for (const key of DERIVED) notifyDerived(key);
	};

	const connectionFor = (community: string | undefined): SocketConnection => {
		const app = appFor(community);

		if (app === homeApp) return home;

		return remotes.get(app)?.connection ?? home;
	};

	const showView = () => {
		if (!viewing) return;

		const target = connectionFor(frameSpace(viewing));

		if (target === viewingOn) return;

		viewingOn?.send(viewChannelFrame());
		viewingOn = target;
		target.send(viewing);
	};

	const open = (app: string): Remote | undefined => {
		const existing = remotes.get(app);

		if (existing || closed) return existing;

		const connection = options.connect(app);

		if (!connection) return undefined;

		const stopEvents = connection.subscribe(dispatch);
		const stopDerived = watchDerived(connection);

		const remote = {
			connection,
			pieces: 0,
			stop: () => {
				stopEvents();
				stopDerived();
			},
		};

		remotes.set(app, remote);
		publish();
		log.info("opened a live socket to another server", { app });

		if (active && Date.now() - active.at < ACTIVITY_RESEND_MS) {
			connection.send(active.frame);
		}

		showView();

		return remote;
	};

	const retire = (app: string) => {
		const remote = remotes.get(app);

		if (!remote) return;

		remotes.delete(app);
		retired += lastEpoch.get(remote.connection) ?? 0;
		lastEpoch.delete(remote.connection);

		if (viewingOn === remote.connection) viewingOn = undefined;

		remote.stop();
		remote.connection.close();
		publish();
	};

	const place = (watch: Watch) => {
		const groups = new Map<string, Required<SubscriptionTarget>>();

		const group = (app: string) => {
			const existing = groups.get(app);

			if (existing) return existing;

			const created = { communities: [], channels: [] } as {
				communities: string[];
				channels: string[];
			};

			groups.set(app, created);

			return created;
		};

		for (const community of watch.target.communities ?? []) {
			(group(appFor(community)).communities as string[]).push(community);
		}

		for (const channel of watch.target.channels ?? []) {
			const app = appFor(spaceAuthority(channel));

			(group(app).channels as string[]).push(channel);
		}

		const releases: (() => void)[] = [];

		for (const [app, target] of groups) {
			if (app === homeApp) {
				releases.push(home.watch(target));

				continue;
			}

			const remote = open(app);

			if (!remote) {
				releases.push(home.watch(target));

				continue;
			}

			remote.pieces += 1;

			const release = remote.connection.watch(target);

			releases.push(() => {
				release();
				remote.pieces -= 1;

				if (remote.pieces === 0 && remotes.get(app) === remote) retire(app);
			});
		}

		return releases;
	};

	const send = (frame: ClientFrame): boolean => {
		const name = frameName(frame);

		if (name === "activity") active = { frame, at: Date.now() };

		if (name === "activity") {
			const sent = home.send(frame);

			for (const remote of remotes.values()) remote.connection.send(frame);

			return sent;
		}

		if (name === "viewChannel") {
			const target = connectionFor(frameSpace(frame));

			if (viewingOn && viewingOn !== target) viewingOn.send(viewChannelFrame());

			viewing = frameSpace(frame) ? frame : undefined;
			viewingOn = viewing ? target : undefined;

			return target.send(frame);
		}

		return connectionFor(frameSpace(frame)).send(frame);
	};

	const epoch = (): number | undefined => {
		const current = home.epoch();

		if (current === undefined) return undefined;

		let total = retired + current;

		for (const connection of connections) {
			if (connection === home) continue;

			const seen = connection.epoch();

			if (seen !== undefined) lastEpoch.set(connection, seen);

			total += lastEpoch.get(connection) ?? 0;
		}

		return total;
	};

	const granted = (): SubscriptionSets => {
		return union(connections.map((connection) => connection.granted()));
	};

	const denied = (): SubscriptionSets => {
		return union(connections.map((connection) => connection.denied()));
	};

	return {
		...home,
		subscribe: hub.subscribe,
		on: (key, listener) => {
			if (!DERIVED.includes(key as DerivedKey)) return home.on(key, listener);

			const getters: { [K in DerivedKey]: () => LiveState[K] } = {
				epoch,
				granted,
				denied,
			};

			const notify = (changed: DerivedKey) => {
				if (changed !== key) return;

				(listener as (value: unknown) => void)(getters[changed]());
			};

			derivedListeners.add(notify);

			return () => {
				derivedListeners.delete(notify);
			};
		},
		send,
		epoch,
		watch: (target) => {
			const watch: Watch = { target, releases: [] };

			watch.releases = place(watch);
			watches.add(watch);

			let released = false;

			return () => {
				if (released) return;

				released = true;
				watches.delete(watch);

				for (const release of watch.releases) release();
			};
		},
		granted,
		denied,
		retry: () => {
			for (const connection of connections) connection.retry();
		},
		close: () => {
			if (closed) return;

			closed = true;

			for (const app of [...remotes.keys()]) retire(app);

			hub.clear();
			home.close();
		},
		managingApp: appFor,
		assign: (next) => {
			const changed =
				next.size !== routes.size ||
				[...next].some(([community, app]) => routes.get(community) !== app);

			if (!changed) return;

			routes = new Map(next);

			for (const watch of watches) {
				const previous = watch.releases;

				watch.releases = place(watch);

				for (const release of previous) release();
			}

			showView();
		},
	};
};
