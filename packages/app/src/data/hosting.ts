import { ColibriError } from "@colibri-social/lib";
import type { Did } from "@colibri-social/sdk";
import {
	isNativeErrorEnvelope,
	startWebAuth as nativeWebAuth,
} from "../auth/native";

type HostingKind = "colibri" | "own";

export type RateLimitKeyView = {
	status: "active" | "rejected";
	setBy: Did;
	setAt: string;
	rejectedAt?: string;
};

export type RateLimitKeyFailure =
	| "keyRejected"
	| "rateLimitsOff"
	| "unreachable"
	| "failed";

export type HostingView = {
	kind: HostingKind;
	account: string;
	server: string;
	connectedBy?: Did;
	connectedAt?: string;
	needsSignIn: boolean;
	needsSignInSince?: string;
	handOverExpiresAt?: string;
	rateLimitKey?: RateLimitKeyView;
};

export type HostSignInFailure =
	| "cancelled"
	| "wrongAccount"
	| "spacesUnsupported"
	| "alreadyHosts"
	| "failed";

export type HostAuthorization =
	| { status: "pending" }
	| { status: "signedIn" }
	| { status: "done"; community: Did }
	| { status: "failed"; failure: HostSignInFailure; signedInAs?: string };

export type AuthorizeHostInput = (
	| {
			intent: "adopt";
			identifier: string;
			name: string;
			description?: string;
			requiresApprovalToJoin?: boolean;
	  }
	| { intent: "reconnect"; identifier: string; community: Did }
) & { returnTo?: string };

type AuthorizeHostResult = { authorizeUrl: string; request: string };

export type HandOverResult = {
	identifier: string;
	password: string;
	expiresAt: string;
};

export type HostingSource = {
	authorizeCommunityHost: (
		input: AuthorizeHostInput,
	) => Promise<AuthorizeHostResult>;
	getCommunityHostAuthorization: (
		request: string,
	) => Promise<HostAuthorization>;
	getCommunityHosting: (community: Did) => Promise<HostingView>;
	handOverCommunityHost: (input: {
		community: Did;
		email: string;
	}) => Promise<HandOverResult>;
	setCommunityHostRateLimitKey: (input: {
		community: Did;
		key: string;
	}) => Promise<RateLimitKeyView>;
	deleteCommunityHostRateLimitKey: (community: Did) => Promise<void>;
};

const RATE_LIMIT_KEY_FAILURES: Record<string, RateLimitKeyFailure> = {
	KeyRejected: "keyRejected",
	RateLimitsOff: "rateLimitsOff",
	HostUnreachable: "unreachable",
};

export const rateLimitKeyFailureOf = (error: unknown): RateLimitKeyFailure => {
	if (!(error instanceof ColibriError)) return "failed";

	return RATE_LIMIT_KEY_FAILURES[error.code] ?? "failed";
};

const FAILURES = new Set<HostSignInFailure>([
	"cancelled",
	"wrongAccount",
	"spacesUnsupported",
	"alreadyHosts",
	"failed",
]);

export const toHostAuthorization = (wire: {
	status: string;
	community?: string;
	failure?: string;
	signedInAs?: string;
}): HostAuthorization => {
	if (wire.status === "done" && wire.community) {
		return { status: "done", community: wire.community as Did };
	}

	if (wire.status === "failed") {
		const failure = FAILURES.has(wire.failure as HostSignInFailure)
			? (wire.failure as HostSignInFailure)
			: "failed";

		return {
			status: "failed",
			failure,
			...(wire.signedInAs ? { signedInAs: wire.signedInAs } : {}),
		};
	}

	if (wire.status === "signedIn") return { status: "signedIn" };

	return { status: "pending" };
};

export class HostSignInError extends Error {
	constructor(
		readonly failure: HostSignInFailure,
		readonly signedInAs?: string,
	) {
		super(`host sign-in ended with ${failure}`);
		this.name = "HostSignInError";
	}
}

const POLL_MS = 2_000;
const APP_RETURN_SCHEME = "social.colibri";

export const APP_HOST_RETURN_URL = `${APP_RETURN_SCHEME}:/host`;

const nudges = new Set<() => void>();

export const checkHostAuthorizationNow = () => {
	for (const nudge of [...nudges]) nudge();
};

export const waitForHostAuthorization = (
	source: Pick<HostingSource, "getCommunityHostAuthorization">,
	request: string,
	options: {
		signal?: AbortSignal;
		intervalMs?: number;
		onSignedIn?: () => void;
	} = {},
): Promise<HostAuthorization & { status: "done" | "failed" }> => {
	return new Promise((resolve, reject) => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let checking = false;
		let finished = false;
		let signedIn = false;

		const finish = () => {
			finished = true;
			clearTimeout(timer);
			globalThis.window?.removeEventListener("focus", check);
			globalThis.document?.removeEventListener("visibilitychange", check);
			nudges.delete(check);
			options.signal?.removeEventListener("abort", abort);
		};

		const abort = () => {
			finish();
			reject(new HostSignInError("cancelled"));
		};

		const schedule = () => {
			clearTimeout(timer);
			timer = setTimeout(check, options.intervalMs ?? POLL_MS);
		};

		async function check() {
			if (finished || checking) return;

			checking = true;

			try {
				const result = await source.getCommunityHostAuthorization(request);

				if (finished) return;

				if (result.status === "done" || result.status === "failed") {
					finish();
					resolve(result);

					return;
				}

				if (result.status === "signedIn" && !signedIn) {
					signedIn = true;
					options.onSignedIn?.();
				}
			} catch (error) {
				if (finished) return;

				finish();
				reject(error);

				return;
			} finally {
				checking = false;
			}

			schedule();
		}

		if (options.signal?.aborted) {
			abort();

			return;
		}

		options.signal?.addEventListener("abort", abort);
		globalThis.window?.addEventListener("focus", check);
		globalThis.document?.addEventListener("visibilitychange", check);
		nudges.add(check);
		schedule();
	});
};

export type ExternalTab = {
	go: (url: string) => void;
	close: () => void;
	returnTo?: string;
};

const openInAuthSession = async (
	url: string,
	open: (url: string) => void,
	webAuth: typeof nativeWebAuth,
) => {
	try {
		await webAuth(url, APP_RETURN_SCHEME);
	} catch (error) {
		if (!isNativeErrorEnvelope(error) || error.code !== "Cancelled") {
			open(url);

			return;
		}
	}

	checkHostAuthorizationNow();
};

export const prepareExternalTab = (
	open: (url: string) => void,
	native: boolean,
	webAuth: typeof nativeWebAuth = nativeWebAuth,
): ExternalTab => {
	if (native) {
		return {
			go: (url) => void openInAuthSession(url, open, webAuth),
			close: () => {},
			returnTo: APP_HOST_RETURN_URL,
		};
	}

	const tab = window.open("about:blank", "_blank");

	if (tab) tab.opener = null;

	return {
		go: (url) => {
			if (tab && !tab.closed) tab.location.href = url;
			else open(url);
		},
		close: () => {
			if (tab && !tab.closed) tab.close();
		},
	};
};
