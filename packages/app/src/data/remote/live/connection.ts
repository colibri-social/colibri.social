import {
	AUTH_SUBPROTOCOL,
	type ClientFrame,
	ColibriError,
	classifyThrown,
	createLogger,
	decodeFrame,
	EVENTS_LXM,
	EVENTS_PATH,
	encodeFrame,
	frameIs,
	heartbeatFrame,
	subscribeFrame,
	subscriptionTargets,
	unsubscribeFrame,
} from "@colibri-social/lib";
import { type Accessor, createSignal } from "solid-js";
import type { BlobLocator } from "../../emoji";
import type { LiveEvent } from "../../source";
import { toLiveEvents } from "./frames";
import {
	createSubscriptionLedger,
	isEmptyDelta,
	mergeDelta,
	type SubscriptionDelta,
	type SubscriptionSets,
	type SubscriptionTarget,
} from "./ledger";

const log = createLogger("live");

export type LiveStatus = "connecting" | "open" | "reconnecting" | "unreachable";

export type WriteMode = "normal" | "queued" | "readOnly";

export type DrainNotice = {
	deadline: number;
	reason: string | undefined;
	host: string;
};

export type ServiceAuthAgent = {
	com: {
		atproto: {
			server: {
				getServiceAuth(params: {
					aud: string;
					lxm?: string;
					exp?: number;
				}): Promise<{ data: { token: string } }>;
			};
		};
	};
};

export type LiveSocket = Pick<
	WebSocket,
	"readyState" | "send" | "close" | "addEventListener"
>;

type LiveEnvironment = {
	onWake: (wake: () => void) => () => void;
};

export type LiveConnectionOptions = {
	agent: ServiceAuthAgent;
	appViewHost: string;
	serviceRef: string;
	emojiBlobUrl?: BlobLocator;
	onAuthFailure?: (error: ColibriError) => void;
	isSessionDead?: () => boolean;
	createSocket?: (url: string, protocols: string[]) => LiveSocket;
	environment?: LiveEnvironment | null;
	random?: () => number;
	pickHost?: (avoid: ReadonlySet<string>) => string | null;
	refreshHosts?: () => Promise<void>;
};

export type LiveConnection = {
	subscribe: (listener: (event: LiveEvent) => void) => () => void;
	status: Accessor<LiveStatus>;
	epoch: Accessor<number | undefined>;
	retryAt: Accessor<number | undefined>;
	close: () => void;
	retry: () => void;
	watch: (target: SubscriptionTarget) => () => void;
	send: (frame: ClientFrame) => boolean;
	granted: Accessor<SubscriptionSets>;
	denied: Accessor<SubscriptionSets>;
	host: Accessor<string>;
	writeMode: Accessor<WriteMode>;
	drain: Accessor<DrainNotice | undefined>;
	moveTo: (host: string) => void;
};

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
export const HEARTBEAT_MS = 20_000;
const STALE_MS = 30_000;
export const PROBE_TIMEOUT_MS = 5_000;
export const UNREACHABLE_AFTER = 4;
const SUSPECT_AFTER = 2;
export const SUSPECT_MS = 2 * 60_000;
const HOST_REFRESH_THROTTLE_MS = 60_000;
export const HANDOVER_TIMEOUT_MS = 10_000;
const SERVICE_RESTART = 1012;

const OPEN = 1;

const VIEW_CHANNEL = "social.colibri.beta.sync.defs#viewChannel";
const ACTIVITY = "social.colibri.beta.sync.defs#activity";
export const ACTIVITY_RESEND_MS = 60_000;

const isViewChannel = (frame: ClientFrame): boolean => {
	return (frame as { $type?: string }).$type === VIEW_CHANNEL;
};

const isActivity = (frame: ClientFrame): boolean => {
	return (frame as { $type?: string }).$type === ACTIVITY;
};

const viewsChannel = (frame: ClientFrame): boolean => {
	return typeof (frame as { channel?: unknown }).channel === "string";
};

const asWriteMode = (mode: string): WriteMode => {
	return mode === "queued" || mode === "readOnly" ? mode : "normal";
};

const isRejection = (code: number): boolean => {
	return code === 1008 || (code >= 4400 && code <= 4499);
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

const browserEnvironment = (): LiveEnvironment | null => {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return null;
	}

	return {
		onWake: (wake) => {
			const onVisible = () => {
				if (document.visibilityState === "visible") wake();
			};

			document.addEventListener("visibilitychange", onVisible);
			window.addEventListener("online", wake);
			window.addEventListener("focus", wake);

			return () => {
				document.removeEventListener("visibilitychange", onVisible);
				window.removeEventListener("online", wake);
				window.removeEventListener("focus", wake);
			};
		},
	};
};

const NOTHING: SubscriptionSets = {
	communities: new Set(),
	channels: new Set(),
};

export const createLiveConnection = (
	options: LiveConnectionOptions,
): LiveConnection => {
	const createSocket =
		options.createSocket ??
		((url: string, protocols: string[]) => new WebSocket(url, protocols));

	const random = options.random ?? Math.random;

	const sessionDead = () => {
		return options.isSessionDead?.() ?? false;
	};

	const [host, setHost] = createSignal(socketUrl(options.appViewHost));
	const [writeMode, setWriteMode] = createSignal<WriteMode>("normal");
	const [drain, setDrain] = createSignal<DrainNotice>();
	const draining = new Map<string, number>();
	const hostFailures = new Map<string, number>();

	const listeners = new Set<(event: LiveEvent) => void>();
	const [status, setStatus] = createSignal<LiveStatus>("connecting");
	const [retryAt, setRetryAt] = createSignal<number | undefined>();
	const [granted, setGranted] = createSignal<SubscriptionSets>(NOTHING);
	const [confirmed, setConfirmed] = createSignal(false);
	const [epoch, setEpoch] = createSignal<number>();
	let subscriptions = 0;
	const ledger = createSubscriptionLedger();

	let ws: LiveSocket | null = null;
	let heartbeat: ReturnType<typeof setInterval> | null = null;
	let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	let probeTimer: ReturnType<typeof setTimeout> | null = null;
	let handoverTimer: ReturnType<typeof setTimeout> | null = null;
	let closed = false;
	let hadConnectedOnce = false;
	let attempt = 0;
	let failures = 0;
	let lastFrameAt = Date.now();
	let generation = 0;
	let connectStartedAt: number | null = null;
	let viewing: ClientFrame | null = null;
	let previous: LiveSocket | null = null;
	let pendingHost: string | null = null;
	let active: { frame: ClientFrame; at: number } | null = null;
	let hostsRefreshedAt = Number.NEGATIVE_INFINITY;

	const backoffMs = (n: number): number => {
		const capped = Math.min(RECONNECT_BASE_MS * 2 ** n, RECONNECT_MAX_MS);

		return capped * (0.8 + random() * 0.4);
	};

	const settleFailure = () => {
		failures++;

		if (hadConnectedOnce) {
			setStatus("reconnecting");

			return;
		}

		setStatus(failures >= UNREACHABLE_AFTER ? "unreachable" : "connecting");
	};

	const scheduleReconnect = () => {
		if (closed || sessionDead()) return;

		const delay = backoffMs(attempt++);

		setRetryAt(Date.now() + delay);
		reconnectTimer = setTimeout(connect, delay);
	};

	const sendFrame = (frame: ClientFrame): boolean => {
		if (isViewChannel(frame)) viewing = viewsChannel(frame) ? frame : null;
		if (isActivity(frame)) active = { frame, at: Date.now() };
		if (ws?.readyState !== OPEN) return false;

		ws.send(encodeFrame(frame));

		return true;
	};

	let pendingAdds: SubscriptionDelta | null = null;
	let pendingRemovals: SubscriptionDelta | null = null;
	let flushQueued = false;

	const flushSubscriptions = () => {
		flushQueued = false;

		const removals = pendingRemovals;

		pendingRemovals = null;

		if (removals && !isEmptyDelta(removals)) {
			sendFrame(
				unsubscribeFrame(
					subscriptionTargets(removals.communities, removals.channels),
				),
			);
		}

		const adds = pendingAdds;

		pendingAdds = null;

		if (adds && !isEmptyDelta(adds)) {
			sendFrame(
				subscribeFrame(subscriptionTargets(adds.communities, adds.channels)),
			);
		}
	};

	const queueFlush = () => {
		if (flushQueued) return;

		flushQueued = true;
		queueMicrotask(flushSubscriptions);
	};

	const resubscribeAll = () => {
		pendingAdds = null;
		pendingRemovals = null;
		flushQueued = false;
		setConfirmed(false);
		setGranted(NOTHING);
		subscriptions += 1;
		setEpoch(subscriptions);

		const wanted = ledger.wanted();

		if (wanted.communities.size > 0 || wanted.channels.size > 0) {
			sendFrame(
				subscribeFrame(
					subscriptionTargets(wanted.communities, wanted.channels),
				),
			);
		}

		if (viewing) sendFrame(viewing);

		if (
			active &&
			Date.now() - active.at < ACTIVITY_RESEND_MS &&
			ws?.readyState === OPEN
		) {
			ws.send(encodeFrame(active.frame));
		}
	};

	const dispatch = (event: LiveEvent) => {
		for (const listener of listeners) {
			try {
				listener(event);
			} catch (err) {
				log.error("a live listener threw", {
					type: event.$type,
					code: classifyThrown(err).code,
				});
			}
		}
	};

	const stopHeartbeat = () => {
		if (!heartbeat) return;

		clearInterval(heartbeat);
		heartbeat = null;
	};

	const clearProbe = () => {
		if (!probeTimer) return;

		clearTimeout(probeTimer);
		probeTimer = null;
	};

	const clearReconnect = () => {
		setRetryAt(undefined);

		if (!reconnectTimer) return;

		clearTimeout(reconnectTimer);
		reconnectTimer = null;
	};

	const reportAuthFailure = (error: ColibriError) => {
		options.onAuthFailure?.(error);
	};

	const avoided = (): Set<string> => {
		const at = Date.now();

		for (const [url, until] of draining) {
			if (until <= at) draining.delete(url);
		}

		return new Set(draining.keys());
	};

	const nextUrl = (): string => {
		if (pendingHost) {
			const target = socketUrl(pendingHost);

			pendingHost = null;

			return target;
		}

		const avoid = avoided();
		const current = host();

		if (!avoid.has(current) && !options.pickHost) return current;

		const picked = options.pickHost?.(
			new Set(
				[...avoid].map((url) => new URL(url).origin.replace(/^ws/, "http")),
			),
		);

		return picked ? socketUrl(picked) : current;
	};

	const refreshHostsSoon = () => {
		if (!options.refreshHosts) return;
		if (Date.now() - hostsRefreshedAt < HOST_REFRESH_THROTTLE_MS) return;

		hostsRefreshedAt = Date.now();

		void options.refreshHosts().catch((err) => {
			log.warn("couldn't refresh the nodes after a failure", {
				code: classifyThrown(err).code,
			});
		});
	};

	const noteHostFailure = (url: string) => {
		const count = (hostFailures.get(url) ?? 0) + 1;

		if (count < SUSPECT_AFTER) {
			hostFailures.set(url, count);

			return;
		}

		hostFailures.delete(url);
		draining.set(url, Date.now() + SUSPECT_MS);
		log.warn("avoiding an unresponsive node", { host: new URL(url).host });
		refreshHostsSoon();
	};

	const retirePrevious = () => {
		const stale = previous;

		if (handoverTimer) clearTimeout(handoverTimer);

		handoverTimer = null;
		previous = null;
		stale?.close();
	};

	const awaitHandover = (socket: LiveSocket) => {
		if (!previous) return;

		const wanted = ledger.wanted();

		if (wanted.communities.size === 0 && wanted.channels.size === 0) {
			retirePrevious();

			return;
		}

		handoverTimer = setTimeout(() => {
			handoverTimer = null;

			if (ws !== socket) return;

			log.warn("the new node didn't confirm the subscriptions in time");
			retirePrevious();
		}, HANDOVER_TIMEOUT_MS);
	};

	const markDraining = (url: string) => {
		const until = Date.now() + SUSPECT_MS;

		draining.set(url, Math.max(draining.get(url) ?? 0, until));
		refreshHostsSoon();
	};

	async function connect(): Promise<void> {
		if (closed || sessionDead()) return;

		clearReconnect();

		const url = nextUrl();

		setHost(url);

		const myGeneration = ++generation;

		connectStartedAt = Date.now();

		let token: string;

		try {
			const { data } = await options.agent.com.atproto.server.getServiceAuth({
				aud: options.serviceRef,
				lxm: EVENTS_LXM,
			});

			token = data.token;
		} catch (err) {
			const failure = classifyThrown(err, {
				method: "com.atproto.server.getServiceAuth",
			});

			log.error("live token fetch failed", { code: failure.code });

			if (closed || myGeneration !== generation) return;

			reportAuthFailure(failure);
			connectStartedAt = null;
			settleFailure();
			scheduleReconnect();

			return;
		}

		if (closed || myGeneration !== generation) return;

		let socket: LiveSocket;

		try {
			socket = createSocket(url, [AUTH_SUBPROTOCOL, token]);
		} catch (err) {
			log.error("live socket could not be created", {
				code: classifyThrown(err).code,
			});

			connectStartedAt = null;
			settleFailure();
			scheduleReconnect();

			return;
		}

		ws = socket;

		socket.addEventListener("open", () => {
			if (closed || ws !== socket) return;

			connectStartedAt = null;
			log.info("live socket opened", { host: new URL(url).host });
			hadConnectedOnce = true;
			attempt = 0;
			failures = 0;
			lastFrameAt = Date.now();
			setStatus("open");
			stopHeartbeat();

			heartbeat = setInterval(() => {
				if (closed || ws !== socket) return;

				probeLiveness();
			}, HEARTBEAT_MS);

			resubscribeAll();
			awaitHandover(socket);
		});

		socket.addEventListener("message", (message) => {
			if (closed || (ws !== socket && previous !== socket)) {
				socket.close();

				return;
			}

			lastFrameAt = Date.now();

			if (ws === socket) hostFailures.delete(url);

			const raw = String(message.data);
			const frame = decodeFrame(raw);

			if (!frame) return;

			if (frameIs(frame, "writeState")) {
				if (ws === socket) setWriteMode(asWriteMode(frame.mode));

				return;
			}

			if (frameIs(frame, "drainNotice")) {
				if (ws === socket) handleDrain(socket, frame.deadline, frame.reason);

				return;
			}

			if (frameIs(frame, "subscribed")) {
				if (ws === socket && previous) retirePrevious();

				setGranted({
					communities: new Set(frame.communities),
					channels: new Set(frame.channels),
				});

				setConfirmed(true);

				return;
			}

			if (frameIs(frame, "error")) {
				log.warn("the live socket reported an error", { error: frame.error });

				return;
			}

			for (const event of toLiveEvents(frame, {
				emojiBlobUrl: options.emojiBlobUrl,
			})) {
				dispatch(event);
			}
		});

		socket.addEventListener("close", (event) => {
			if (previous === socket) {
				previous = null;

				return;
			}

			clearProbe();

			if (ws !== socket) return;

			stopHeartbeat();
			ws = null;
			setEpoch(undefined);

			if (closed) return;

			connectStartedAt = null;
			log.warn("live socket closed", { code: event.code });

			if (isRejection(event.code)) {
				reportAuthFailure(
					new ColibriError({
						code: "AuthRequired",
						message: `the event socket rejected the handshake (${event.code})`,
						context: { closeCode: event.code, closeReason: event.reason },
					}),
				);
			} else if (event.code === SERVICE_RESTART) {
				markDraining(url);
			} else {
				noteHostFailure(url);
			}

			settleFailure();
			scheduleReconnect();
		});

		socket.addEventListener("error", () => {
			log.error("live socket errored");
		});
	}

	function handleDrain(
		socket: LiveSocket,
		deadline: string,
		reason: string | undefined,
	): void {
		const at = Date.parse(deadline);
		const until = Number.isFinite(at) ? at : Date.now() + 60_000;
		const current = host();

		draining.set(current, until);

		const alternative = pickAlternative(current);

		if (alternative) {
			log.info("moving the event socket to another node", { reason });
			handOver(socket, alternative);

			return;
		}

		if (!options.refreshHosts) {
			announceDrain(until, reason, current);

			return;
		}

		void options
			.refreshHosts()
			.catch((err) => {
				log.warn("couldn't refresh the nodes for a drain", {
					code: classifyThrown(err).code,
				});
			})
			.then(() => {
				if (closed || ws !== socket || host() !== current) return;

				const refreshed = pickAlternative(current);

				if (refreshed) {
					log.info("moving the event socket to another node", { reason });
					handOver(socket, refreshed);

					return;
				}

				announceDrain(until, reason, current);
			});
	}

	function pickAlternative(current: string): string | null {
		const alternative = options.pickHost?.(
			new Set(
				[...avoided()].map((url) => new URL(url).origin.replace(/^ws/, "http")),
			),
		);

		return alternative && socketUrl(alternative) !== current
			? alternative
			: null;
	}

	function announceDrain(
		until: number,
		reason: string | undefined,
		current: string,
	): void {
		setDrain({ deadline: until, reason, host: current });

		log.info("the node is going offline and no other node is available", {
			reason,
		});
	}

	function handOver(socket: LiveSocket, target: string): void {
		if (closed || sessionDead()) return;

		retirePrevious();
		previous = socket;
		ws = null;
		stopHeartbeat();
		clearProbe();
		pendingHost = target;
		setDrain(undefined);
		void connect();
	}

	function forceReconnect(): void {
		if (closed || sessionDead()) return;

		if (connectStartedAt !== null && Date.now() - connectStartedAt < STALE_MS) {
			return;
		}

		clearProbe();
		clearReconnect();
		stopHeartbeat();
		attempt = 0;

		const stale = ws;

		ws = null;
		setEpoch(undefined);
		stale?.close();

		if (hadConnectedOnce) setStatus("reconnecting");

		void connect();
	}

	const probeLiveness = () => {
		if (closed || sessionDead()) return;

		if (ws?.readyState !== OPEN) {
			forceReconnect();

			return;
		}

		if (probeTimer) return;

		const probedAt = Date.now();

		if (!sendFrame(heartbeatFrame())) {
			forceReconnect();

			return;
		}

		probeTimer = setTimeout(() => {
			probeTimer = null;

			if (closed || ws?.readyState !== OPEN) return;
			if (lastFrameAt >= probedAt) return;

			log.warn("no reply to the liveness probe, reconnecting");
			noteHostFailure(host());
			forceReconnect();
		}, PROBE_TIMEOUT_MS);
	};

	const environment =
		options.environment === undefined
			? browserEnvironment()
			: options.environment;

	const unwatchEnvironment = environment?.onWake(probeLiveness);

	void connect();

	return {
		subscribe: (listener) => {
			listeners.add(listener);

			return () => {
				listeners.delete(listener);
			};
		},
		status,
		epoch,
		retryAt,
		close: () => {
			if (closed) return;

			closed = true;
			setEpoch(undefined);
			unwatchEnvironment?.();
			clearProbe();
			clearReconnect();
			stopHeartbeat();

			const socket = ws;

			ws = null;
			socket?.close();
			retirePrevious();
			listeners.clear();
		},
		retry: () => {
			if (closed || sessionDead()) return;

			connectStartedAt = null;
			forceReconnect();
		},
		watch: (target) => {
			const added = ledger.retain(target);

			if (!isEmptyDelta(added)) {
				pendingAdds = mergeDelta(pendingAdds, added);
				queueFlush();
			}

			let released = false;

			return () => {
				if (released) return;

				released = true;

				const dropped = ledger.release(target);

				if (!isEmptyDelta(dropped)) {
					pendingRemovals = mergeDelta(pendingRemovals, dropped);
					queueFlush();
				}
			};
		},
		send: sendFrame,
		host,
		writeMode,
		drain,
		moveTo: (target) => {
			if (closed || socketUrl(target) === host()) return;

			if (ws?.readyState === OPEN) {
				handOver(ws, target);

				return;
			}

			pendingHost = target;
			forceReconnect();
		},
		granted,
		denied: () => (confirmed() ? ledger.missing(granted()) : NOTHING),
	};
};
