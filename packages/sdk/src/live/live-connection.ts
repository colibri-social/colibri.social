import {
	appViewServiceRef,
	type ClientFrame,
	type ColibriError,
	createLogger,
} from "@colibri-social/lib";
import { appViewOrigin } from "../appview.js";
import { emojiBlobLocator } from "../emoji/locator.js";
import type { LiveEvent } from "../events.js";
import type { Transport } from "../transport.js";
import {
	type AutoWatch,
	startAutoWatch,
	type WatchScope,
} from "./auto-watch.js";
import { createSocketConnection } from "./connection.js";
import type { SubscriptionTarget } from "./ledger.js";
import { createLiveMesh, type LiveMesh } from "./mesh.js";
import { type LiveEvents, typedEvent } from "./typed-events.js";
import type {
	LiveEnvironment,
	LiveSocket,
	LiveState,
	SocketConnection,
} from "./types.js";

const log = createLogger("live");

export type LiveConnectionOptions = {
	transport: Transport;
	watch?: WatchScope;
	environment?: LiveEnvironment | null;
	onAuthFailure?: (error: ColibriError) => void;
	isSessionDead?: () => boolean;
	createSocket?: (url: string, protocols: string[]) => LiveSocket;
	random?: () => number;
};

export type LiveEventMap = LiveState & LiveEvents;

type Listener<K extends keyof LiveEventMap> = (value: LiveEventMap[K]) => void;

const STATE_KEYS: ReadonlySet<string> = new Set<keyof LiveState>([
	"status",
	"epoch",
	"retryAt",
	"granted",
	"denied",
	"host",
	"writeMode",
	"drain",
]);

const isStateKey = (key: string): key is keyof LiveState => {
	return STATE_KEYS.has(key);
};

const warnRemoteFailure = (error: ColibriError) => {
	log.warn("another server rejected the live socket", { code: error.code });
};

export class LiveConnection {
	private mesh: LiveMesh;
	private options: LiveConnectionOptions;
	private autoWatch: AutoWatch;

	readonly transport: Transport;

	constructor(options: LiveConnectionOptions) {
		this.options = options;
		this.transport = options.transport;

		const home = this.connect(
			this.transport.appViewDid,
			this.transport.appView,
			options.onAuthFailure,
		);

		this.mesh = createLiveMesh({
			home,
			homeApp: this.transport.appViewDid,
			connect: this.connectRemote,
		});

		void this.transport.ready.then(this.rebalance);

		this.autoWatch = startAutoWatch({
			mesh: this.mesh,
			transport: this.transport,
			scope: options.watch ?? "all",
		});
	}

	status = () => {
		return this.mesh.status();
	};

	epoch = () => {
		return this.mesh.epoch();
	};

	retryAt = () => {
		return this.mesh.retryAt();
	};

	granted = () => {
		return this.mesh.granted();
	};

	denied = () => {
		return this.mesh.denied();
	};

	host = () => {
		return this.mesh.host();
	};

	writeMode = () => {
		return this.mesh.writeMode();
	};

	drain = () => {
		return this.mesh.drain();
	};

	on = <K extends keyof LiveEventMap>(
		key: K,
		listener: Listener<K>,
	): (() => void) => {
		if (isStateKey(key)) {
			return this.mesh.on(key, listener as (value: unknown) => void);
		}

		return this.mesh.subscribe((event) => {
			const typed = typedEvent(event);

			if (typed?.name === key) {
				(listener as (payload: unknown) => void)(typed.payload);
			}
		});
	};

	subscribe = (listener: (event: LiveEvent) => void): (() => void) => {
		return this.mesh.subscribe(listener);
	};

	watch = (target: SubscriptionTarget): (() => void) => {
		return this.mesh.watch(target);
	};

	send = (frame: ClientFrame): boolean => {
		return this.mesh.send(frame);
	};

	watchSpace = (community: string) => {
		this.autoWatch.include(community);
	};

	unwatchSpace = (community: string) => {
		this.autoWatch.exclude(community);
	};

	refreshSpaces = () => {
		this.autoWatch.refresh();
	};

	spacesListed = (): Promise<void> => {
		return this.autoWatch.ready;
	};

	watchedSpaces = (): string[] => {
		return this.autoWatch.watching();
	};

	assign = (routes: ReadonlyMap<string, string>) => {
		this.mesh.assign(routes);
	};

	managingApp = (community: string | undefined): string => {
		return this.mesh.managingApp(community);
	};

	moveTo = (host: string) => {
		this.mesh.moveTo(host);
	};

	rebalance = () => {
		const nodes = this.transport.nodes;
		const best = nodes?.endpointFor("live");

		if (best && nodes?.worthMoving(this.mesh.host(), best)) {
			this.mesh.moveTo(best);
		}
	};

	retry = () => {
		this.mesh.retry();
	};

	close = () => {
		this.autoWatch.stop();
		this.mesh.close();
	};

	private connect = (
		app: string,
		origin: string,
		onAuthFailure: ((error: ColibriError) => void) | undefined,
	): SocketConnection => {
		const nodes = this.transport.nodesFor(app);

		return createSocketConnection({
			serviceAuth: this.transport.serviceAuth,
			appViewHost: nodes?.endpointFor("live") ?? origin,
			pickHost: nodes ? (avoid) => nodes.endpointFor("live", avoid) : undefined,
			refreshHosts: nodes ? () => nodes.refresh() : undefined,
			serviceRef: appViewServiceRef(app),
			emojiBlobUrl: emojiBlobLocator(origin),
			onAuthFailure,
			isSessionDead: this.options.isSessionDead,
			environment: this.options.environment,
			createSocket: this.options.createSocket,
			random: this.options.random,
		});
	};

	private connectRemote = (app: string): SocketConnection | undefined => {
		const origin = appViewOrigin(app);

		if (!origin) return undefined;

		const connection = this.connect(app, origin, warnRemoteFailure);
		const nodes = this.transport.nodesFor(app);

		if (!nodes) return connection;

		void nodes.refreshIfStale().then(() => {
			const best = nodes.endpointFor("live");

			if (best && nodes.worthMoving(connection.host(), best)) {
				connection.moveTo(best);
			}
		});

		return connection;
	};
}
