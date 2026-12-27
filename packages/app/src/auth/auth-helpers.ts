import {
	BrowserOAuthClient,
	type OAuthSession,
} from "@atproto/oauth-client-browser";
import {
	ColibriError,
	classifyOAuthError,
	classifyThrown,
	createLogger,
	isColibriError,
	isRequestedScopeResource,
	isStorageFailure,
} from "@colibri-social/lib";
import type { LoadOAuthClient } from "./auth-types";
import { SIGN_IN_PATH } from "./callback";
import { withDeadline } from "./deadline";
import { createOAuthFetch } from "./fetch";
import { handleResolver, plcDirectoryUrl } from "./identity";
import { UNATTRIBUTED_REJECTION } from "./session-health";

export const log = createLogger("auth");

export const SUB_KEY = "sub";

export const RETURN_KEY = "colibri:return-to";

export const HANDLED_LINK_KEY = "colibri:handled-deep-link";

export const FALLBACK_FLAG_KEY = "colibri:oauth-storage-fallback";

export const SCOPE_PAUSED_KEY = "colibri:scope-prompt-paused";

export const SCOPE_REAPPROVAL_KEY = "colibri:scope-reapproval";

export const LAST_HANDLE_KEY = "colibri:last-handle";

export const METADATA_RETRY_MS = 2_000;

export const GRANT_REFRESH_AFTER_MS = 15 * 60_000;

export const NEAR_EXPIRY_MS = 5 * 60_000;

export const REFRESH_LEAD_MS = 60_000;

export const SIGN_IN_TIMEOUT_MS = 75_000;

export const STARTUP_TIMEOUT_MS = 30_000;

export const BEFORE_SIGN_OUT_TIMEOUT_MS = 3_000;

export const RECONNECT_BASE_MS = 5_000;

export const RECONNECT_MAX_MS = 60_000;

export const PRIMARY_DATABASE = {
	durability: "strict",
	cleanupInterval: 300_000,
} as const;

export const FALLBACK_DATABASE = {
	backend: "localstorage",
	name: "@atproto-oauth-client-fallback",
	cleanupInterval: 300_000,
} as const;

export type DatabaseOptions =
	| typeof PRIMARY_DATABASE
	| typeof FALLBACK_DATABASE;

export const defaultLoadClient: LoadOAuthClient = async (options) => {
	const shared = {
		handleResolver,
		plcDirectoryUrl: plcDirectoryUrl(),
		fetch: createOAuthFetch(),
		databaseOptions: options.database,
		onSessionDeleted: options.onSessionDeleted,
		onSessionUpdated: options.onSessionUpdated,
	};

	if (options.clientMetadata) {
		return new BrowserOAuthClient({
			...shared,
			clientMetadata: options.clientMetadata,
		});
	}

	return BrowserOAuthClient.load({ ...shared, clientId: options.clientId });
};

export const safeStorage = (
	pick: () => Pick<Storage, "getItem" | "setItem" | "removeItem">,
) => {
	return {
		get: (key: string): string | null => {
			try {
				return pick().getItem(key);
			} catch {
				return null;
			}
		},
		set: (key: string, value: string) => {
			try {
				pick().setItem(key, value);
			} catch {}
		},
		remove: (key: string) => {
			try {
				pick().removeItem(key);
			} catch {}
		},
	};
};

export const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> => {
	return withDeadline(
		promise,
		ms,
		() => new DOMException("Sign-in timed out", "TimeoutError"),
	);
};

export const hostOf = (url: string): string | undefined => {
	try {
		return new URL(url).host;
	} catch {
		return undefined;
	}
};

export const asSignInError = (err: unknown): ColibriError => {
	if (isColibriError(err)) return err;

	const fromProvider = classifyOAuthError(err);

	if (fromProvider) return fromProvider;

	if (isStorageFailure(err)) {
		return new ColibriError({ code: "StorageStalled", cause: err });
	}

	return classifyThrown(err);
};

export const isNearExpiry = (expiresAt: Date | undefined) => {
	const at = expiresAt?.getTime();

	return at !== undefined && at - Date.now() <= NEAR_EXPIRY_MS;
};

export const expiresSoon = async (oauth: OAuthSession) => {
	try {
		return isNearExpiry((await oauth.getTokenInfo(false)).expiresAt);
	} catch {
		return false;
	}
};

export const refreshPending = async (oauth: OAuthSession) => {
	try {
		const at = (await oauth.getTokenInfo(false)).expiresAt?.getTime();

		return at !== undefined && at - Date.now() <= REFRESH_LEAD_MS;
	} catch {
		return false;
	}
};

export const BADGE_DOCS_PATH = "/docs/users/account/badges#claim-your-badge";

export const isDocsReturnPath = (path: string) => {
	return path === BADGE_DOCS_PATH;
};

export const isReturnablePath = (path: string) => {
	return path.startsWith("/app") && !path.startsWith(SIGN_IN_PATH);
};

export const readStringList = (raw: string | null, field: string): string[] => {
	if (!raw) return [];

	try {
		const parsed = JSON.parse(raw) as Record<string, unknown>;
		const list = parsed[field];

		return Array.isArray(list)
			? list.filter((item): item is string => typeof item === "string")
			: [];
	} catch {
		return [];
	}
};

export const readField = (raw: string | null, field: string): unknown => {
	if (!raw) return undefined;

	try {
		return (JSON.parse(raw) as Record<string, unknown>)[field];
	} catch {
		return undefined;
	}
};

export const scopeNoticeKey = (method: string) => {
	return method === UNATTRIBUTED_REJECTION || isRequestedScopeResource(method)
		? method
		: UNATTRIBUTED_REJECTION;
};
