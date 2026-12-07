import {
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import { reportError } from "../sentry/report";

export const SIGNED_IN_AT_KEY = "colibri:signed-in-at";
export const REFRESHED_AT_KEY = "colibri:session-refreshed-at";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const TAG_MAX_LENGTH = 200;

const log = createLogger("session");

export type SessionEndSource = "dead" | "deleted" | "restore";

type SessionStamps = {
	get: (key: string) => string | null;
};

export type SessionEnd = {
	source: SessionEndSource;
	cause: unknown;
	native: boolean;
	stamps: SessionStamps;
	host?: string;
	now?: number;
};

export const ageBucket = (ms: number | undefined): string => {
	if (ms === undefined) return "unknown";
	if (ms < HOUR_MS) return "under-1h";
	if (ms < DAY_MS) return "under-1d";
	if (ms < 7 * DAY_MS) return "under-1w";
	if (ms < 14 * DAY_MS) return "under-2w";

	return "2w-or-more";
};

const elapsed = (
	stamps: SessionStamps,
	key: string,
	now: number,
): number | undefined => {
	const at = Number(stamps.get(key));

	return Number.isFinite(at) && at > 0 ? now - at : undefined;
};

const visibility = (): string => {
	return typeof document === "undefined" ? "unknown" : document.visibilityState;
};

export const reportSessionEnd = (end: SessionEnd): ColibriError => {
	const now = end.now ?? Date.now();
	const failure = classifyThrown(end.cause);
	const sessionAgeMs = elapsed(end.stamps, SIGNED_IN_AT_KEY, now);
	const sinceRefreshMs = elapsed(end.stamps, REFRESHED_AT_KEY, now);
	const reason = failure.serverMessage ?? "none";

	log.warn("the session ended", { code: failure.code, source: end.source });

	return reportError(
		new ColibriError({
			code: failure.code,
			status: failure.status,
			serverMessage: failure.serverMessage,
			severity: "warning",
			context: failure.context,
			cause: end.cause,
		}),
		{
			stage: "session-end",
			fingerprint: `session-end|${end.source}|${failure.code}`,
			tags: {
				"session.source": end.source,
				"session.reason": reason.slice(0, TAG_MAX_LENGTH),
				"session.age": ageBucket(sessionAgeMs),
				"session.since_refresh": ageBucket(sinceRefreshMs),
				"session.native": String(end.native),
				"session.visibility": visibility(),
			},
			contexts: {
				session: {
					sessionAgeMs,
					sinceRefreshMs,
					host: end.host,
				},
			},
		},
	);
};
