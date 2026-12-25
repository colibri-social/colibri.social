import {
	AUTH_SUBPROTOCOL,
	type ClientFrame,
	ColibriError,
	classifyThrown,
	createLogger,
	decodeFrame,
	EVENTS_LXM,
	encodeFrame,
	frameIs,
	heartbeatFrame,
} from "@colibri-social/lib";
import { toLiveEvents } from "./frames/index.js";
import { createDrainHandler, createHandoverSlot } from "./handover.js";
import { createHostTracker, socketUrl } from "./hosts.js";
import { createEventHub } from "./hub.js";
import { createLiveness } from "./liveness.js";
import { createReconnector } from "./reconnect.js";
import { createConnectionState } from "./state.js";
import { createSubscriptionQueue } from "./subscriptions.js";
import type {
	LiveSocket,
	SocketConnection,
	SocketConnectionOptions,
	WriteMode,
} from "./types.js";
import { NOTHING } from "./types.js";

const log = createLogger("live");

const STALE_MS = 30_000;
const SERVICE_RESTART = 1012;
const OPEN = 1;

const VIEW_CHANNEL = "social.colibri.beta.sync.defs#viewChannel";
const ACTIVITY = "social.colibri.beta.sync.defs#activity";
export const ACTIVITY_RESEND_MS = 60_000;

const frameType = (frame: ClientFrame): string | undefined => {
	return (frame as { $type?: string }).$type;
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

export const createSocketConnection = (
	options: SocketConnectionOptions,
): SocketConnection => {
	const createSocket =
		options.createSocket ??
		((url: string, protocols: string[]) => new WebSocket(url, protocols));

	const sessionDead = () => {
		return options.isSessionDead?.() ?? false;
	};

	const { store: state, view } = createConnectionState(
		options.appViewHost,
		(granted) => queue.missing(granted),
	);

	const hosts = createHostTracker(options);
	const hub = createEventHub();
	let subscriptions = 0;
	let ws: LiveSocket | null = null;
	let closed = false;
	let lastFrameAt = Date.now();
	let generation = 0;
	let connectStartedAt: number | null = null;
	let viewing: ClientFrame | null = null;
	let pendingHost: string | null = null;
	let rebalanceOnOpen = false;
	let active: { frame: ClientFrame; at: number } | null = null;

	const sendFrame = (frame: ClientFrame): boolean => {
		const type = frameType(frame);

		if (type === VIEW_CHANNEL) viewing = viewsChannel(frame) ? frame : null;
		if (type === ACTIVITY) active = { frame, at: Date.now() };
		if (ws?.readyState !== OPEN) return false;

		ws.send(encodeFrame(frame));

		return true;
	};

	const queue = createSubscriptionQueue(sendFrame);

	const reconnector = createReconnector({
		random: options.random ?? Math.random,
		canRetry: () => !closed && !sessionDead(),
		connect: () => void connect(),
		setStatus: (status) => state.set("status", status),
		setRetryAt: (at) => state.set("retryAt", at),
	});

	const handover = createHandoverSlot({
		hasWanted: queue.hasWanted,
		isCurrent: (socket) => ws === socket,
	});

	const liveness = createLiveness({
		closed: () => closed,
		active: () => !closed && !sessionDead(),
		isOpen: () => ws?.readyState === OPEN,
		sendProbe: () => sendFrame(heartbeatFrame()),
		lastFrameAt: () => lastFrameAt,
		onBroken: () => forceReconnect(),
		onUnresponsive: () => {
			hosts.noteFailure(state.get("host"));
			forceReconnect();
		},
	});

	const handleDrain = createDrainHandler({
		hosts,
		refreshHosts: options.refreshHosts,
		currentHost: () => state.get("host"),
		stillOn: (socket, host) => {
			return !closed && ws === socket && state.get("host") === host;
		},
		handOver: (socket, target) => handOver(socket, target),
		announce: (notice) => state.set("drain", notice),
	});

	const resubscribeAll = () => {
		state.set("confirmed", false);
		state.set("granted", NOTHING);
		subscriptions += 1;
		state.set("epoch", subscriptions);
		queue.resubscribe();

		if (viewing) sendFrame(viewing);

		if (
			active &&
			Date.now() - active.at < ACTIVITY_RESEND_MS &&
			ws?.readyState === OPEN
		) {
			ws.send(encodeFrame(active.frame));
		}
	};

	const nextUrl = (): string => {
		if (!pendingHost) return hosts.next(state.get("host"));

		const target = socketUrl(pendingHost);

		pendingHost = null;

		return target;
	};

	const handleFrame = (socket: LiveSocket, url: string, raw: string) => {
		lastFrameAt = Date.now();

		if (ws === socket) hosts.noteAlive(url);

		const frame = decodeFrame(raw);

		if (!frame) return;

		if (frameIs(frame, "writeState")) {
			if (ws === socket) state.set("writeMode", asWriteMode(frame.mode));

			return;
		}

		if (frameIs(frame, "rateLimits")) {
			if (ws === socket) {
				state.set("rateLimits", {
					messages: frame.messages,
					reactions: frame.reactions,
				});
			}

			return;
		}

		if (frameIs(frame, "drainNotice")) {
			if (ws === socket) handleDrain(socket, frame.deadline, frame.reason);

			return;
		}

		if (frameIs(frame, "subscribed")) {
			if (ws === socket && handover.pending()) handover.retire();

			state.set("granted", {
				communities: new Set(frame.communities),
				channels: new Set(frame.channels),
			});

			state.set("confirmed", true);

			return;
		}

		if (frameIs(frame, "error")) {
			log.warn("the live socket reported an error", { error: frame.error });

			return;
		}

		const events = toLiveEvents(frame, { emojiBlobUrl: options.emojiBlobUrl });

		for (const event of events) hub.dispatch(event);
	};

	const handleClose = (socket: LiveSocket, url: string, event: CloseEvent) => {
		if (handover.forget(socket)) return;

		liveness.clearProbe();

		if (ws !== socket) return;

		liveness.stop();
		ws = null;
		state.set("epoch", undefined);

		if (closed) return;

		connectStartedAt = null;
		log.warn("live socket closed", { code: event.code });

		if (isRejection(event.code)) {
			options.onAuthFailure?.(
				new ColibriError({
					code: "AuthRequired",
					message: `the event socket rejected the handshake (${event.code})`,
					context: { closeCode: event.code, closeReason: event.reason },
				}),
			);
		} else if (event.code === SERVICE_RESTART) {
			hosts.markDraining(url);
		} else {
			hosts.noteFailure(url);
		}

		reconnector.fail();
	};

	const fetchToken = async (): Promise<string | ColibriError> => {
		try {
			return await options.serviceAuth({
				aud: options.serviceRef,
				lxm: EVENTS_LXM,
			});
		} catch (err) {
			return classifyThrown(err, {
				method: "com.atproto.server.getServiceAuth",
			});
		}
	};

	const open = (url: string, token: string): LiveSocket | null => {
		try {
			return createSocket(url, [AUTH_SUBPROTOCOL, token]);
		} catch (err) {
			log.error("live socket could not be created", {
				code: classifyThrown(err).code,
			});

			return null;
		}
	};

	const attach = (socket: LiveSocket, url: string) => {
		socket.addEventListener("open", () => {
			if (closed || ws !== socket) return;

			connectStartedAt = null;
			log.info("live socket opened", { host: new URL(url).host });
			reconnector.opened();
			lastFrameAt = Date.now();
			state.set("status", "open");
			liveness.start(() => !closed && ws === socket);
			resubscribeAll();
			handover.await(socket);

			if (rebalanceOnOpen) rebalance();
		});

		socket.addEventListener("message", (message) => {
			if (closed || (ws !== socket && !handover.holds(socket))) {
				socket.close();

				return;
			}

			handleFrame(socket, url, String(message.data));
		});

		socket.addEventListener("close", (event) => {
			handleClose(socket, url, event);
		});

		socket.addEventListener("error", () => {
			log.error("live socket errored");
		});
	};

	async function connect(): Promise<void> {
		if (closed || sessionDead()) return;

		reconnector.clear();

		const url = nextUrl();

		state.set("host", url);

		const myGeneration = ++generation;

		connectStartedAt = Date.now();

		const token = await fetchToken();

		if (token instanceof ColibriError) {
			log.error("live token fetch failed", { code: token.code });

			if (closed || myGeneration !== generation) return;

			options.onAuthFailure?.(token);
		}

		if (closed || myGeneration !== generation) return;

		const socket = token instanceof ColibriError ? null : open(url, token);

		if (!socket) {
			connectStartedAt = null;
			reconnector.fail();

			return;
		}

		ws = socket;
		attach(socket, url);
	}

	function handOver(socket: LiveSocket, target: string): void {
		if (closed || sessionDead()) return;

		handover.hold(socket);
		ws = null;
		liveness.stop();
		liveness.clearProbe();
		pendingHost = target;
		state.set("drain", undefined);
		void connect();
	}

	function rebalance(): void {
		if (closed || handover.pending()) return;

		rebalanceOnOpen = ws?.readyState !== OPEN;

		if (!ws || rebalanceOnOpen) return;

		const current = state.get("host");
		const target = hosts.alternative(current);

		if (!target || !options.worthMoving?.(current, target)) return;

		log.info("moving the event socket to a faster node");
		handOver(ws, target);
	}

	function forceReconnect(): void {
		if (closed || sessionDead()) return;

		if (connectStartedAt !== null && Date.now() - connectStartedAt < STALE_MS) {
			return;
		}

		liveness.clearProbe();
		reconnector.clear();
		liveness.stop();
		reconnector.restart();

		const stale = ws;

		ws = null;
		state.set("epoch", undefined);
		stale?.close();

		if (reconnector.everConnected()) state.set("status", "reconnecting");

		void connect();
	}

	const unwatchEnvironment = options.environment?.onWake(liveness.probe);

	void connect();

	return {
		...view,
		subscribe: hub.subscribe,
		close: () => {
			if (closed) return;

			closed = true;
			state.set("epoch", undefined);
			unwatchEnvironment?.();
			liveness.clearProbe();
			reconnector.clear();
			liveness.stop();

			const socket = ws;

			ws = null;
			socket?.close();
			handover.retire();
			hub.clear();
		},
		retry: () => {
			if (closed || sessionDead()) return;

			connectStartedAt = null;
			forceReconnect();
		},
		watch: queue.watch,
		send: sendFrame,
		rebalance,
		moveTo: (target) => {
			if (closed || socketUrl(target) === state.get("host")) return;

			if (ws?.readyState === OPEN) {
				handOver(ws, target);

				return;
			}

			pendingHost = target;
			forceReconnect();
		},
	};
};
