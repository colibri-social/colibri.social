import { describe, expect, it, vi } from "vitest";
import {
	ageBucket,
	REFRESHED_AT_KEY,
	reportSessionEnd,
	SIGNED_IN_AT_KEY,
} from "./session-end";

const reportError = vi.hoisted(() =>
	vi.fn((err: unknown, _options?: unknown) => err),
);

vi.mock("../sentry/report", () => ({ reportError }));

const HOUR_MS = 3_600_000;
const NOW = 100 * 24 * HOUR_MS;

const stampsOf = (values: Record<string, string>) => {
	return { get: (key: string) => values[key] ?? null };
};

const replayed = () => {
	const refusal = Object.assign(new Error("Refresh token replayed"), {
		error: "invalid_grant",
		errorDescription: "Refresh token replayed",
	});

	const err = new Error("Refresh token replayed", { cause: refusal });

	err.name = "TokenRefreshError";

	return err;
};

describe("ageBucket", () => {
	it("sorts ages into coarse buckets", () => {
		expect(ageBucket(undefined)).toBe("unknown");
		expect(ageBucket(HOUR_MS - 1)).toBe("under-1h");
		expect(ageBucket(23 * HOUR_MS)).toBe("under-1d");
		expect(ageBucket(3 * 24 * HOUR_MS)).toBe("under-1w");
		expect(ageBucket(10 * 24 * HOUR_MS)).toBe("under-2w");
		expect(ageBucket(14 * 24 * HOUR_MS)).toBe("2w-or-more");
	});
});

describe("reportSessionEnd", () => {
	it("reports the PDS reason with the session age", () => {
		reportError.mockClear();

		const reported = reportSessionEnd({
			source: "deleted",
			cause: replayed(),
			native: false,
			host: "pds.example.com",
			now: NOW,
			stamps: stampsOf({
				[SIGNED_IN_AT_KEY]: String(NOW - 26 * HOUR_MS),
				[REFRESHED_AT_KEY]: String(NOW - 2 * HOUR_MS),
			}),
		});

		expect(reported.code).toBe("ExpiredToken");
		expect(reported.severity).toBe("warning");
		expect(reported.context.oauthError).toBe("invalid_grant");

		const options = reportError.mock.calls[0]?.[1];

		expect(options).toMatchObject({
			stage: "session-end",
			fingerprint: "session-end|deleted|ExpiredToken",
			tags: {
				"session.source": "deleted",
				"session.reason": "Refresh token replayed",
				"session.age": "under-1w",
				"session.since_refresh": "under-1d",
				"session.native": "false",
			},
			contexts: {
				session: {
					sessionAgeMs: 26 * HOUR_MS,
					sinceRefreshMs: 2 * HOUR_MS,
					host: "pds.example.com",
				},
			},
		});
	});

	it("reports an unknown age for a session signed in before tracking", () => {
		reportError.mockClear();

		reportSessionEnd({
			source: "restore",
			cause: replayed(),
			native: true,
			now: NOW,
			stamps: stampsOf({}),
		});

		expect(reportError.mock.calls[0]?.[1]).toMatchObject({
			tags: {
				"session.age": "unknown",
				"session.since_refresh": "unknown",
				"session.native": "true",
			},
		});
	});
});
