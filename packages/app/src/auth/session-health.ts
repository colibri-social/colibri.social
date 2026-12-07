import {
	ColibriError,
	type ColibriErrorCode,
	classifyOAuthError,
	classifyThrown,
	createLogger,
	needsReauthentication,
	readEnvelope,
} from "@colibri-social/lib";
import { type Accessor, createSignal } from "solid-js";
import { reportError } from "../sentry/report";
import { SPACE_TOKEN_REJECTED } from "./fetch";

const log = createLogger("session");

export const FAILURE_WINDOW_MS = 60_000;
const FAILURES_UNTIL_DEAD = 3;
export const RESUME_GRACE_MS = 30_000;
export const METADATA_GRACE_MS = 300_000;
const HARD_CODES = new Set<ColibriErrorCode>(["ExpiredToken", "InvalidToken"]);
const SOFT_CODES = new Set<ColibriErrorCode>(["AuthRequired"]);

const REFRESH_REFUSED_CODES = new Set<ColibriErrorCode>([
	"OAuthConfigRejected",
	"OAuthGrantExpired",
]);

const MINT_LXM = "com.atproto.server.getServiceAuth";

export const endsSession = (code: ColibriErrorCode): boolean => {
	return HARD_CODES.has(code) || REFRESH_REFUSED_CODES.has(code);
};

const NOT_SESSION_CODES = new Set([
	"invalid_dpop_proof",
	"use_dpop_nonce",
	SPACE_TOKEN_REJECTED,
]);

export type SessionHealth = {
	dead: Accessor<boolean>;
	deadCode: Accessor<ColibriErrorCode | undefined>;
	scopesRejected: Accessor<boolean>;
	rejectedMethods: Accessor<ReadonlySet<string>>;
	noteAuthFailure: (code: ColibriErrorCode, startedIn?: number) => void;
	noteAuthSuccess: () => void;
	noteResume: () => void;
	noteScopesRejected: (method?: string) => void;
	clearScopeRejections: () => void;
	noteSessionDeleted: (cause: unknown) => void;
	markDead: (code: ColibriErrorCode) => void;
	observe: (url: string, pending: Promise<Response>) => Promise<Response>;
	reset: () => void;
	suspend: () => void;
};

const dpopCode = async (res: Response): Promise<string | undefined> => {
	const challenge = res.headers.get("www-authenticate");

	if (challenge?.startsWith("DPoP")) {
		const fromHeader = /error="([^"]+)"/.exec(challenge)?.[1];

		if (fromHeader) return fromHeader;
	}

	try {
		return readEnvelope(await res.clone().text()).code;
	} catch {
		return undefined;
	}
};

export const UNATTRIBUTED_REJECTION = "";

export type SessionHealthOptions = {
	onScopesRejected?: (method: string) => void;
	refresh?: () => Promise<unknown>;
	refreshDue?: () => Promise<boolean>;
	online?: () => boolean;
	onDead?: (code: ColibriErrorCode) => void;
	onDeleted?: (cause: unknown) => void;
};

const browserOnline = (): boolean => {
	return typeof navigator === "undefined" || navigator.onLine !== false;
};

export const createSessionHealth = (
	now: () => number = Date.now,
	options: SessionHealthOptions = {},
): SessionHealth => {
	const [dead, setDead] = createSignal(false);
	const [deadCode, setDeadCode] = createSignal<ColibriErrorCode>();

	const [rejectedMethods, setRejectedMethods] = createSignal<
		ReadonlySet<string>
	>(new Set());

	const scopesRejected = () => {
		return rejectedMethods().size > 0;
	};

	const online = options.online ?? browserOnline;
	let suspended = false;
	let failures = 0;
	let windowStartedAt = 0;
	let resumedAt: number | undefined;
	let refreshedAt: number | undefined;
	let refreshEpoch = 0;
	let refreshing: Promise<void> | undefined;
	let metadataFailingSince: number | undefined;

	const kill = (code: ColibriErrorCode): boolean => {
		if (suspended || dead()) return false;

		setDeadCode(code);
		setDead(true);
		log.warn("the session can no longer be used", { code });

		return true;
	};

	const markDead = (code: ColibriErrorCode) => {
		if (!kill(code)) return;

		if (options.onDead) {
			options.onDead(code);

			return;
		}

		reportError(new ColibriError({ code, severity: "warning" }), {
			stage: "session",
		});
	};

	const refreshSession = () => {
		const refresh = options.refresh;

		if (!refresh || refreshing) return;

		const started = options.refreshDue
			? options.refreshDue().then((needed) => (needed ? refresh() : undefined))
			: refresh();

		refreshing = started.then(
			() => {
				refreshedAt = now();
				refreshEpoch += 1;
				failures = 0;
				metadataFailingSince = undefined;
			},
			(err: unknown) => {
				log.warn("refreshing the session after a rejection failed", {
					code: classifyThrown(err).code,
				});
			},
		);

		void refreshing.finally(() => {
			refreshing = undefined;
		});
	};

	const inResumeGrace = (at: number) => {
		return resumedAt !== undefined && at - resumedAt < RESUME_GRACE_MS;
	};

	const refreshedRecently = (at: number) => {
		return refreshedAt !== undefined && at - refreshedAt <= FAILURE_WINDOW_MS;
	};

	const noteAuthFailure = (
		code: ColibriErrorCode,
		startedIn: number = refreshEpoch,
	) => {
		if (suspended || dead()) return;

		if (HARD_CODES.has(code)) {
			markDead(code);

			return;
		}

		if (REFRESH_REFUSED_CODES.has(code)) {
			markDead("ExpiredToken");

			return;
		}

		if (code === "OAuthMetadataUnreachable") {
			const at = now();

			metadataFailingSince ??= at;

			if (at - metadataFailingSince >= METADATA_GRACE_MS) {
				markDead("ExpiredToken");
			}

			return;
		}

		if (!SOFT_CODES.has(code) || !online()) return;

		const at = now();

		if (options.refresh) {
			if (inResumeGrace(at) || !refreshedRecently(at)) {
				refreshSession();

				return;
			}

			if (startedIn !== refreshEpoch) return;
		} else if (inResumeGrace(at)) {
			return;
		}

		if (failures === 0 || at - windowStartedAt > FAILURE_WINDOW_MS) {
			failures = 1;
			windowStartedAt = at;
		} else {
			failures += 1;
		}

		if (failures >= FAILURES_UNTIL_DEAD) markDead(code);
	};

	const noteAuthSuccess = () => {
		failures = 0;
		metadataFailingSince = undefined;
	};

	return {
		dead,
		deadCode,
		scopesRejected,
		rejectedMethods,
		noteAuthFailure,
		noteAuthSuccess,
		noteResume: () => {
			resumedAt = now();
			failures = 0;
		},
		noteScopesRejected: (method) => {
			if (suspended) return;

			const current = rejectedMethods();
			const key = method ?? UNATTRIBUTED_REJECTION;

			if (current.has(key)) return;
			if (key === UNATTRIBUTED_REJECTION && current.size > 0) return;

			setRejectedMethods(new Set([...current, key]));
			log.warn("a call was rejected for missing access", { method: key });
			options.onScopesRejected?.(key);
		},
		clearScopeRejections: () => setRejectedMethods(new Set<string>()),
		noteSessionDeleted: (cause) => {
			if (suspended) return;

			options.onDeleted?.(cause);

			const code = classifyThrown(cause).code;

			if (needsReauthentication(code)) {
				kill(code);

				return;
			}

			log.info("the saved sign-in was dropped without an auth failure", {
				code,
			});
		},
		markDead,
		observe: (url, pending) => {
			const startedIn = refreshEpoch;

			return pending.then(
				async (res) => {
					if (res.ok) noteAuthSuccess();
					else if (res.status === 401 && !url.includes(MINT_LXM)) {
						const code = await dpopCode(res);

						if (!code || !NOT_SESSION_CODES.has(code)) {
							noteAuthFailure("AuthRequired", startedIn);
						}
					}

					return res;
				},
				(err: unknown) => {
					const failure = classifyOAuthError(err) ?? classifyThrown(err);

					noteAuthFailure(failure.code, startedIn);

					throw err;
				},
			);
		},
		reset: () => {
			suspended = false;
			failures = 0;
			metadataFailingSince = undefined;
			resumedAt = undefined;
			refreshedAt = undefined;
			setDead(false);
			setDeadCode(undefined);
			setRejectedMethods(new Set<string>());
		},
		suspend: () => {
			suspended = true;
			setDead(false);
			setDeadCode(undefined);
		},
	};
};
