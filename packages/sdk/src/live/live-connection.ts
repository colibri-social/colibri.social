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
import { startRebalancer } from "./rebalancer.js";
import { type LiveEvents, typedEvent } from "./typed-events.js";
import type {
	LiveEnvironment,
	LiveSocket,
	LiveState,
	SocketConnection,
} from "./types.js";

const log = createLogger("live");

/**
 * Options for `new LiveConnection()`.
 */
export type LiveConnectionOptions = {
	transport: Transport;
	/**
	 * The Spaces to receive events from. Defaults to `"all"`.
	 */
	watch?: WatchScope;
	/**
	 * Wake signals, such as a browser tab becoming visible, that make the
	 * connection reconnect right away. Pass `null` in Node.
	 */
	environment?: LiveEnvironment | null;
	/**
	 * Runs when the AppView rejects the account's token.
	 */
	onAuthFailure?: (error: ColibriError) => void;
	/**
	 * Stops reconnecting while this returns `true`, such as after a sign-out.
	 */
	isSessionDead?: () => boolean;
	/**
	 * Creates the WebSocket. Defaults to the global `WebSocket`.
	 */
	createSocket?: (url: string, protocols: string[]) => LiveSocket;
	random?: () => number;
};

/**
 * Everything `LiveConnection.on` accepts: typed events and state keys.
 */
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
	"rateLimits",
]);

const isStateKey = (key: string): key is keyof LiveState => {
	return STATE_KEYS.has(key);
};

const warnRemoteFailure = (error: ColibriError) => {
	log.warn("another server rejected the live socket", { code: error.code });
};

/**
 * The live event socket. It picks the closest node, reconnects with backoff,
 * moves off nodes that drain, returns to a faster node when one is available,
 * and opens a socket to other AppViews for the Spaces they manage.
 *
 * @example
 * ```ts
 * const live = new LiveConnection({ transport });
 *
 * live.on("message", ({ channel, message }) => {
 * 	console.log(channel, message.text);
 * });
 * ```
 */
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

	/**
	 * The connection status.
	 */
	status = () => {
		return this.mesh.status();
	};

	/**
	 * Counts the subscriptions sent so far. It changes on every reconnect, when
	 * events may have been missed.
	 */
	epoch = () => {
		return this.mesh.epoch();
	};

	/**
	 * When the next reconnect attempt starts, as a timestamp in milliseconds.
	 */
	retryAt = () => {
		return this.mesh.retryAt();
	};

	/**
	 * The Spaces and channels the AppView sends events for.
	 */
	granted = () => {
		return this.mesh.granted();
	};

	/**
	 * The Spaces and channels the AppView refused to send events for.
	 */
	denied = () => {
		return this.mesh.denied();
	};

	/**
	 * The socket URL of the node in use.
	 */
	host = () => {
		return this.mesh.host();
	};

	/**
	 * Whether the AppView accepts writes, queues them, or is read-only.
	 */
	writeMode = () => {
		return this.mesh.writeMode();
	};

	/**
	 * The notice of a node that is about to shut down, if one was sent.
	 */
	drain = () => {
		return this.mesh.drain();
	};

	rateLimits = () => {
		return this.mesh.rateLimits();
	};

	/**
	 * Listens to a typed event, such as `message`, or to changes of a state
	 * key, such as `status`.
	 *
	 * @returns A function that removes the listener.
	 */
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

	/**
	 * Receives every raw `LiveEvent`, including the ones without a typed event.
	 *
	 * @returns A function that removes the listener.
	 */
	subscribe = (listener: (event: LiveEvent) => void): (() => void) => {
		return this.mesh.subscribe(listener);
	};

	/**
	 * Subscribes to Spaces or channels outside the watch scope.
	 *
	 * @returns A function that ends the subscription.
	 */
	watch = (target: SubscriptionTarget): (() => void) => {
		return this.mesh.watch(target);
	};

	/**
	 * Sends a frame on the home socket.
	 *
	 * @returns `false` when the socket isn't open.
	 */
	send = (frame: ClientFrame): boolean => {
		return this.mesh.send(frame);
	};

	/**
	 * Adds a Space to the watch scope.
	 */
	watchSpace = (community: string) => {
		this.autoWatch.include(community);
	};

	/**
	 * Removes a Space from the watch scope.
	 */
	unwatchSpace = (community: string) => {
		this.autoWatch.exclude(community);
	};

	/**
	 * Lists the account's Spaces again, to pick up joins and leaves.
	 */
	refreshSpaces = () => {
		this.autoWatch.refresh();
	};

	/**
	 * Resolves once the first list of Spaces has been watched.
	 */
	spacesListed = (): Promise<void> => {
		return this.autoWatch.ready;
	};

	/**
	 * The DIDs of the watched Spaces.
	 */
	watchedSpaces = (): string[] => {
		return this.autoWatch.watching();
	};

	/**
	 * Tells the connection which AppView manages each Space.
	 *
	 * @param routes Space DID to the managing AppView's service DID.
	 */
	assign = (routes: ReadonlyMap<string, string>) => {
		this.mesh.assign(routes);
	};

	/**
	 * Returns the service DID of the AppView that manages a Space.
	 */
	managingApp = (community: string | undefined): string => {
		return this.mesh.managingApp(community);
	};

	/**
	 * Moves the home socket to another node.
	 */
	moveTo = (host: string) => {
		this.mesh.moveTo(host);
	};

	/**
	 * Moves the home socket to the fastest live node, if it's enough faster.
	 */
	rebalance = () => {
		this.mesh.rebalance();
	};

	/**
	 * Reconnects now, without waiting for the backoff.
	 */
	retry = () => {
		this.mesh.retry();
	};

	/**
	 * Closes every socket and stops reconnecting.
	 */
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

		const connection = createSocketConnection({
			serviceAuth: this.transport.serviceAuth,
			appViewHost: nodes?.endpointFor("live") ?? origin,
			pickHost: nodes ? (avoid) => nodes.endpointFor("live", avoid) : undefined,
			refreshHosts: nodes ? () => nodes.refresh() : undefined,
			worthMoving: nodes?.worthMoving,
			serviceRef: appViewServiceRef(app),
			emojiBlobUrl: emojiBlobLocator(origin),
			onAuthFailure,
			isSessionDead: this.options.isSessionDead,
			environment: this.options.environment,
			createSocket: this.options.createSocket,
			random: this.options.random,
		});

		if (!nodes) return connection;

		const stopRebalancing = startRebalancer({
			nodes,
			connection,
			random: this.options.random,
		});

		return {
			...connection,
			close: () => {
				stopRebalancing();
				connection.close();
			},
		};
	};

	private connectRemote = (app: string): SocketConnection | undefined => {
		const origin = appViewOrigin(app);

		if (!origin) return undefined;

		const connection = this.connect(app, origin, warnRemoteFailure);
		const nodes = this.transport.nodesFor(app);

		void nodes?.refreshIfStale().then(connection.rebalance);

		return connection;
	};
}
