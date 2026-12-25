import type { ClientFrame, ColibriError } from "@colibri-social/lib";
import type { BlobLocator } from "../emoji/model.js";
import type { LiveEvent } from "../events.js";
import type { RateLimits } from "../outbox/rate-budget.js";
import type { SubscriptionSets, SubscriptionTarget } from "./ledger.js";

/**
 * `unreachable` means the first connection failed several times in a row.
 * The connection keeps retrying.
 */
export type LiveStatus = "connecting" | "open" | "reconnecting" | "unreachable";

/**
 * Whether the AppView accepts writes. `queued` means it takes writes and
 * applies them later. `readOnly` means writes are refused.
 */
export type WriteMode = "normal" | "queued" | "readOnly";

/**
 * Sent by a node that is about to shut down.
 */
export type DrainNotice = {
	/**
	 * When the node closes the socket, as a timestamp in milliseconds.
	 */
	deadline: number;
	reason: string | undefined;
	host: string;
};

export type ServiceAuthRequest = {
	aud: string;
	lxm: string;
};

export type ServiceAuth = (request: ServiceAuthRequest) => Promise<string>;

export type LiveSocket = Pick<
	WebSocket,
	"readyState" | "send" | "close" | "addEventListener"
>;

/**
 * Wake signals that make a live connection reconnect at once.
 */
export type LiveEnvironment = {
	/**
	 * Calls `wake` on each signal and returns a function that stops listening.
	 */
	onWake: (wake: () => void) => () => void;
};

export type SocketConnectionOptions = {
	serviceAuth: ServiceAuth;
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
	worthMoving?: (current: string, candidate: string) => boolean;
};

/**
 * The state of a live connection. Each key has a getter on `LiveConnection`.
 */
export type LiveState = {
	status: LiveStatus;
	epoch: number | undefined;
	retryAt: number | undefined;
	granted: SubscriptionSets;
	denied: SubscriptionSets;
	host: string;
	writeMode: WriteMode;
	drain: DrainNotice | undefined;
	rateLimits: RateLimits | undefined;
};

type LiveStateListener = <K extends keyof LiveState>(
	key: K,
	listener: (value: LiveState[K]) => void,
) => () => void;

export type SocketConnection = {
	[K in keyof LiveState]: () => LiveState[K];
} & {
	on: LiveStateListener;
	subscribe: (listener: (event: LiveEvent) => void) => () => void;
	close: () => void;
	retry: () => void;
	watch: (target: SubscriptionTarget) => () => void;
	send: (frame: ClientFrame) => boolean;
	moveTo: (host: string) => void;
	rebalance: () => void;
};

export const NOTHING: SubscriptionSets = {
	communities: new Set(),
	channels: new Set(),
};
