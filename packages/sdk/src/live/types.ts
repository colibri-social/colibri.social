import type { ClientFrame, ColibriError } from "@colibri-social/lib";
import type { BlobLocator } from "../emoji/model.js";
import type { LiveEvent } from "../events.js";
import type { SubscriptionSets, SubscriptionTarget } from "./ledger.js";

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

export type LiveEnvironment = {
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

export type LiveState = {
	status: LiveStatus;
	epoch: number | undefined;
	retryAt: number | undefined;
	granted: SubscriptionSets;
	denied: SubscriptionSets;
	host: string;
	writeMode: WriteMode;
	drain: DrainNotice | undefined;
};

type LiveStateListener = <K extends keyof LiveState>(
	key: K,
	listener: (value: LiveState[K]) => void,
) => () => void;

export type LiveConnection = {
	[K in keyof LiveState]: () => LiveState[K];
} & {
	on: LiveStateListener;
	subscribe: (listener: (event: LiveEvent) => void) => () => void;
	close: () => void;
	retry: () => void;
	watch: (target: SubscriptionTarget) => () => void;
	send: (frame: ClientFrame) => boolean;
	moveTo: (host: string) => void;
};

export const NOTHING: SubscriptionSets = {
	communities: new Set(),
	channels: new Set(),
};
