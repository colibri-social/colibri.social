import { afterEach, describe, expect, it, vi } from "vitest";
import {
	classifyResponse,
	classifyThrown,
	isConnectivityError,
	isRecordNotFound,
	isStorageFailure,
	parseFieldProblems,
	parseRetryAfterMs,
	readEnvelope,
	retryability,
	statusOf,
} from "./classify.js";
import { ColibriError } from "./error.js";

afterEach(() => vi.unstubAllGlobals());

const offline = (value: boolean) => {
	return vi.stubGlobal("navigator", { onLine: !value });
};

describe("readEnvelope", () => {
	it("reads the atproto error envelope", () => {
		expect(readEnvelope('{"error":"Forbidden","message":"nope"}')).toEqual({
			code: "Forbidden",
			message: "nope",
		});
	});

	it("treats a non-JSON body as a bare message", () => {
		expect(readEnvelope("upstream exploded")).toEqual({
			message: "upstream exploded",
		});
	});

	it("treats malformed JSON as a bare message", () => {
		expect(readEnvelope('{"error":')).toEqual({ message: '{"error":' });
	});

	it("returns nothing for an empty body", () => {
		expect(readEnvelope("   ")).toEqual({});
	});
});

describe("classifyResponse", () => {
	it("prefers the declared code over the status", () => {
		const err = classifyResponse({
			status: 400,
			body: '{"error":"NotEnabled","message":"off"}',
		});

		expect(err.code).toBe("NotEnabled");
		expect(err.serverMessage).toBe("off");
	});

	it("keeps the PDS session codes the lexicons never declare", () => {
		const err = classifyResponse({
			status: 401,
			body: '{"error":"ExpiredToken","message":"Token has expired"}',
		});

		expect(err.code).toBe("ExpiredToken");
		expect(err.context.unknownCode).toBeUndefined();
	});

	it("falls back to the status when the code is unknown to the lexicons", () => {
		const err = classifyResponse({
			status: 403,
			body: '{"error":"SomethingNew"}',
		});

		expect(err.code).toBe("Forbidden");
		expect(err.context.unknownCode).toBe("SomethingNew");
	});

	it("treats an unresolvable proxy did as an appview outage, not a bad request", () => {
		for (const message of [
			"could not resolve proxy did",
			"could not resolve proxy did service url",
		]) {
			const err = classifyResponse({
				status: 400,
				body: JSON.stringify({ error: "InvalidRequest", message }),
				method: "social.colibri.beta.actor.getProfile",
			});

			expect(err.code).toBe("Unreachable");
			expect(err.domain).toBe("transport");
			expect(err.retryable).toBe(true);
			expect(err.serverMessage).toBe(message);
			expect(err.context.unknownCode).toBeUndefined();
		}
	});

	it("reads a provider without space methods as lacking spaces support", () => {
		const err = classifyResponse({
			status: 400,
			body: JSON.stringify({
				error: "InvalidRequest",
				message: "No service configured for com.atproto.space.createRecord",
			}),
			method: "com.atproto.space.createRecord",
		});

		expect(err.code).toBe("SpacesUnsupported");
		expect(err.context.unknownCode).toBeUndefined();
	});

	it("classifies a rejected token on a space method apart from the session", () => {
		const body = JSON.stringify({ error: "InvalidToken", message: "bad" });

		const space = classifyResponse({
			status: 401,
			body,
			method: "com.atproto.space.putRecord",
		});

		const other = classifyResponse({
			status: 401,
			body,
			method: "app.bsky.actor.getProfile",
		});

		expect(space.code).toBe("SpaceAuthRejected");
		expect(space.needsReauth).toBe(false);
		expect(other.code).toBe("InvalidToken");
	});

	it("keeps a missing service for other methods a bad request", () => {
		const err = classifyResponse({
			status: 400,
			body: JSON.stringify({
				error: "InvalidRequest",
				message: "No service configured for com.example.thing",
			}),
		});

		expect(err.code).toBe("InvalidRequest");
	});

	it("leaves other InvalidRequest envelopes alone", () => {
		const err = classifyResponse({
			status: 400,
			body: '{"error":"InvalidRequest","message":"did and cid are required"}',
		});

		expect(err.code).toBe("InvalidRequest");
		expect(err.domain).toBe("appview");
		expect(err.retryable).toBe(false);
	});

	it("maps statuses that carry no envelope", () => {
		expect(classifyResponse({ status: 401, body: "" }).code).toBe(
			"AuthRequired",
		);

		expect(classifyResponse({ status: 404, body: "" }).code).toBe("NotFound");

		expect(classifyResponse({ status: 429, body: "" }).code).toBe(
			"RateLimited",
		);

		expect(classifyResponse({ status: 500, body: "" }).code).toBe(
			"InternalError",
		);

		expect(classifyResponse({ status: 502, body: "" }).code).toBe(
			"UpstreamFailure",
		);
	});

	it("marks permission failures as not retryable", () => {
		expect(classifyResponse({ status: 403, body: "" }).retryable).toBe(false);
		expect(classifyResponse({ status: 400, body: "" }).retryable).toBe(false);
	});

	it("marks rate limits and server failures as retryable", () => {
		expect(classifyResponse({ status: 429, body: "" }).retryable).toBe(true);
		expect(classifyResponse({ status: 503, body: "" }).retryable).toBe(true);
	});

	it("carries the method through for reporting", () => {
		const err = classifyResponse({
			status: 500,
			body: "",
			method: "social.colibri.community.getData",
		});

		expect(err.method).toBe("social.colibri.community.getData");
	});
});

describe("parseRetryAfterMs", () => {
	it("reads a delay in seconds", () => {
		expect(parseRetryAfterMs("30", 0)).toBe(30_000);
	});

	it("reads an HTTP date", () => {
		const now = Date.parse("2026-01-01T00:00:00Z");

		expect(parseRetryAfterMs("Thu, 01 Jan 2026 00:00:10 GMT", now)).toBe(
			10_000,
		);
	});

	it("never returns a negative delay for a past date", () => {
		const now = Date.parse("2026-01-01T00:00:30Z");

		expect(parseRetryAfterMs("Thu, 01 Jan 2026 00:00:10 GMT", now)).toBe(0);
	});

	it("is undefined when absent or unparseable", () => {
		expect(parseRetryAfterMs(null, 0)).toBeUndefined();
		expect(parseRetryAfterMs("", 0)).toBeUndefined();
		expect(parseRetryAfterMs("soon", 0)).toBeUndefined();
	});
});

describe("parseFieldProblems", () => {
	it("extracts field messages from an AppView validation failure", () => {
		const message =
			'Failed to validate: [{"path":["name"],"message":"Required"},{"path":["description"],"message":"Too long"}]';

		expect(parseFieldProblems(message)).toEqual([
			{ field: "name", message: "Required" },
			{ field: "description", message: "Too long" },
		]);
	});

	it("returns nothing for a message that is not a validation failure", () => {
		expect(parseFieldProblems("Forbidden")).toEqual([]);
	});

	it("does not throw on malformed validation payloads", () => {
		expect(parseFieldProblems("Failed to validate: not-json")).toEqual([]);
	});

	it("returns nothing when given no message", () => {
		expect(parseFieldProblems(undefined)).toEqual([]);
	});
});

describe("classifyThrown", () => {
	it("passes a ColibriError through untouched", () => {
		const original = new ColibriError({ code: "Forbidden" });

		expect(classifyThrown(original)).toBe(original);
	});

	it("reports offline before anything else", () => {
		offline(true);

		expect(classifyThrown(new TypeError("Failed to fetch")).code).toBe(
			"Offline",
		);
	});

	it("treats a bare fetch TypeError as a dropped connection", () => {
		offline(false);

		expect(classifyThrown(new TypeError("Failed to fetch")).code).toBe(
			"NetworkFailed",
		);
	});

	it("keeps the cause's meaning when the transport wrapper hides it", () => {
		offline(false);

		const wrap = (cause: unknown) => {
			const err = new Error("wrapped");

			err.name = "TransportFailure";
			(err as { cause?: unknown }).cause = cause;

			return err;
		};

		expect(classifyThrown(wrap(new TypeError("Failed to fetch"))).code).toBe(
			"NetworkFailed",
		);

		expect(
			classifyThrown(wrap(new DOMException("timed out", "TimeoutError"))).code,
		).toBe("Timeout");
	});

	it("does not mistake a wrapped connection failure for an expired token", () => {
		offline(false);

		const err = new Error("Failed to fetch");

		err.name = "TransportFailure";
		(err as { cause?: unknown }).cause = new TypeError("Failed to fetch");

		expect(classifyThrown(err).needsReauth).toBe(false);
	});

	it("recognises a stalled local storage", () => {
		offline(false);

		const err = new Error("IndexedDB unavailable");

		expect(classifyThrown(err).code).toBe("StorageStalled");
	});

	it("treats a lost IndexedDB connection as storage, not an ended session", () => {
		offline(false);

		const cause = new Error(
			"Connection to Indexed Database server lost. Refresh the page to try again",
		);

		cause.name = "UnknownError";

		const err = new Error("IndexedDB unavailable: connection lost", { cause });

		err.name = "DBUnavailableError";

		const classified = classifyThrown(err);

		expect(classified.code).toBe("StorageStalled");
		expect(classified.needsReauth).toBe(false);
	});

	it("reads a 403 for an insufficient scope as missing access", () => {
		offline(false);

		const err = Object.assign(
			new Error(
				"Insufficient scope: requires rpc:social.colibri.beta.sync.subscribeEvents",
			),
			{ status: 403 },
		);

		expect(classifyThrown(err).code).toBe("ScopesMissing");
	});

	it("keeps other 403s as forbidden", () => {
		offline(false);

		const err = Object.assign(new Error("Not allowed"), { status: 403 });

		expect(classifyThrown(err).code).toBe("Forbidden");
	});

	it("names a blocked microphone permission", () => {
		offline(false);

		const err = new DOMException("Permission denied", "NotAllowedError");

		expect(classifyThrown(err).code).toBe("DevicePermissionDenied");
	});

	it("names a constraint the input device cannot satisfy", () => {
		offline(false);

		const err = new Error("deviceId not satisfiable");

		err.name = "OverconstrainedError";
		expect(classifyThrown(err).code).toBe("DeviceUnavailable");
	});

	it("names a refused token refresh instead of calling it unexpected", () => {
		offline(false);

		const err = new Error("token refresh failed");

		err.name = "TokenRefreshError";
		expect(classifyThrown(err).code).toBe("ExpiredToken");
		expect(classifyThrown(err).needsReauth).toBe(true);
	});

	it("keeps the PDS reason for a refused token refresh", () => {
		offline(false);

		const refusal = Object.assign(new Error("Refresh token replayed"), {
			error: "invalid_grant",
			errorDescription: "Refresh token replayed",
		});

		const err = new Error("Refresh token replayed", { cause: refusal });

		err.name = "TokenRefreshError";

		const classified = classifyThrown(err, { context: { stage: "restore" } });

		expect(classified.code).toBe("ExpiredToken");
		expect(classified.serverMessage).toBe("Refresh token replayed");

		expect(classified.context).toEqual({
			stage: "restore",
			oauthError: "invalid_grant",
		});
	});

	it("keeps a client-side session drop reason", () => {
		offline(false);

		const err = new Error("The session was deleted by another process");

		err.name = "TokenRefreshError";

		const classified = classifyThrown(err);

		expect(classified.serverMessage).toBe(
			"The session was deleted by another process",
		);

		expect(classified.context.oauthError).toBeUndefined();
	});

	it("keeps a token refresh that failed on the network retryable", () => {
		offline(false);

		const err = new Error("token refresh failed", {
			cause: new TypeError("Failed to fetch"),
		});

		err.name = "TokenRefreshError";
		expect(classifyThrown(err).code).toBe("NetworkFailed");
		expect(classifyThrown(err).needsReauth).toBe(false);
	});

	it("reads an unreachable server behind a token refresh failure", () => {
		offline(false);

		const err = new Error("token refresh failed", {
			cause: new ColibriError({ code: "Unreachable" }),
		});

		err.name = "TokenRefreshError";
		expect(classifyThrown(err).code).toBe("Unreachable");
	});

	it("reads an unreachable server several wrappers deep", () => {
		offline(false);

		const fetchFailure = new Error("Unreachable error", {
			cause: new ColibriError({ code: "Unreachable" }),
		});

		const resolverFailure = new Error("Failed to resolve identity", {
			cause: fetchFailure,
		});

		const wrapped = Object.assign(
			new Error("Failed to resolve identity", { cause: resolverFailure }),
			{ status: 1 },
		);

		expect(classifyThrown(wrapped).code).toBe("Unreachable");
	});

	it("names a revoked session", () => {
		offline(false);

		const err = new Error("session revoked");

		err.name = "TokenRevokedError";
		expect(classifyThrown(err).code).toBe("InvalidToken");
	});

	it.each([
		"The session was deleted by another process",
		"Refresh token replayed",
		"The session was revoked",
		"No refresh token available",
	])("names a dead session that never set a name: %s", (message) => {
		offline(false);

		const err = Object.assign(new Error(message), { sub: "did:plc:abc" });

		expect(err.name).toBe("Error");
		expect(classifyThrown(err).code).toBe("InvalidToken");
		expect(classifyThrown(err).needsReauth).toBe(true);
	});

	it("sees a nameless session error behind a wrapper", () => {
		offline(false);

		const cause = Object.assign(
			new Error("The session was deleted by another process"),
			{ sub: "did:plc:abc" },
		);

		const wrapped = new Error("request failed", { cause });

		expect(classifyThrown(wrapped).code).toBe("InvalidToken");
	});

	it("does not mistake an unrelated error carrying a sub field", () => {
		offline(false);

		const err = Object.assign(new Error("boom"), { sub: "not-a-did" });

		expect(classifyThrown(err).code).toBe("Unexpected");
	});

	it("sees the token failure an XRPCError wrapper hides behind its status", () => {
		offline(false);

		const cause = new Error("The session was deleted by another process");

		cause.name = "TokenRefreshError";

		const wrapped = Object.assign(
			new Error("The session was deleted by another process", { cause }),
			{ status: 1 },
		);

		expect(classifyThrown(wrapped).code).toBe("ExpiredToken");
	});

	it.each([
		1, 2,
	])("ignores a status of %i, which is no HTTP status", (status) => {
		offline(false);

		const err = Object.assign(new Error("network issue"), { status });

		expect(classifyThrown(err).code).toBe("Unexpected");
	});

	it("still reports offline over a token failure", () => {
		offline(true);

		const err = new Error("token refresh failed");

		err.name = "TokenRefreshError";
		expect(classifyThrown(err).code).toBe("Offline");
	});

	it("uses a status carried on the thrown value", () => {
		offline(false);

		const err = Object.assign(new Error("nope"), { status: 403 });

		expect(classifyThrown(err).code).toBe("Forbidden");
	});

	it("falls back to Unexpected and keeps the message", () => {
		offline(false);
		expect(classifyThrown(new Error("boom")).message).toBe("boom");
		expect(classifyThrown(new Error("boom")).code).toBe("Unexpected");
	});

	it("sees through a wrapper that hides a fetch failure in cause", () => {
		offline(false);

		const wrapped = new Error("Failed to fetch (pds.example.com)", {
			cause: new TypeError("Failed to fetch"),
		});

		wrapped.name = "FetchRequestError";

		const classified = classifyThrown(wrapped);

		expect(classified.code).toBe("NetworkFailed");
		expect(classified.message).toBe("Failed to fetch (pds.example.com)");
	});

	it("sees through a wrapper that hides an abort in cause", () => {
		offline(false);

		const abort = new Error("aborted");

		abort.name = "AbortError";

		expect(classifyThrown(new Error("wrapped", { cause: abort })).code).toBe(
			"Timeout",
		);
	});

	it("prefers a status on the wrapper over a cause shape", () => {
		offline(false);

		const wrapped = Object.assign(
			new Error("nope", { cause: new TypeError() }),
			{
				status: 403,
			},
		);

		expect(classifyThrown(wrapped).code).toBe("Forbidden");
	});

	it("survives a cause that points back at itself", () => {
		offline(false);

		const looped: { message: string; cause?: unknown } = { message: "loop" };

		looped.cause = looped;

		expect(classifyThrown(looped).code).toBe("Unexpected");
	});

	it("treats a cross-realm TypeError as a dropped connection", () => {
		offline(false);

		const foreign = { name: "TypeError", message: "Failed to fetch" };

		expect(classifyThrown(foreign).code).toBe("NetworkFailed");
	});

	it("keeps a programming TypeError apart from a dropped connection", () => {
		offline(false);

		for (const message of [
			"Cannot read properties of undefined (reading 'did')",
			'can\'t access property "did", session is undefined',
			"undefined is not an object (evaluating 'session.did')",
			"agent.getRecord is not a function",
			"Failed to construct 'URL': Invalid URL",
		]) {
			expect(classifyThrown(new TypeError(message)).code).toBe("Unexpected");
		}

		expect(
			isConnectivityError(new TypeError("Cannot read properties of null")),
		).toBe(false);
	});

	it("still treats a fetch TypeError from any engine as a dropped connection", () => {
		offline(false);

		for (const message of [
			"Failed to fetch",
			"NetworkError when attempting to fetch resource.",
			"Load failed",
			"fetch failed",
		]) {
			expect(classifyThrown(new TypeError(message)).code).toBe("NetworkFailed");
		}
	});

	it("stringifies a thrown non-Error", () => {
		offline(false);
		expect(classifyThrown("canceled").message).toBe("canceled");
	});
});

describe("isConnectivityError", () => {
	it("recognises a bare fetch TypeError", () => {
		expect(isConnectivityError(new TypeError("Failed to fetch"))).toBe(true);
	});

	it("recognises a fetch TypeError hidden behind a wrapper", () => {
		const wrapped = new Error("Failed to fetch (pds.example.com)", {
			cause: new TypeError("Failed to fetch"),
		});

		wrapped.name = "FetchRequestError";

		expect(isConnectivityError(wrapped)).toBe(true);
	});

	it("stays false for an unrelated failure", () => {
		expect(isConnectivityError(new Error("boom"))).toBe(false);
	});
});

describe("statusOf", () => {
	it("reads a status off a duck-typed error", () => {
		expect(statusOf({ status: 429 })).toBe(429);
	});

	it("reads a status off a ColibriError", () => {
		expect(statusOf(new ColibriError({ code: "NotFound", status: 404 }))).toBe(
			404,
		);
	});

	it("is undefined when there is no status", () => {
		expect(statusOf(new Error("boom"))).toBeUndefined();
	});
});

describe("isStorageFailure", () => {
	it("matches the storage error names the OAuth client throws", () => {
		const named = new Error("nope");

		named.name = "DBUnavailableError";
		expect(isStorageFailure(named)).toBe(true);
	});

	it("matches a force-closed IndexedDB connection", () => {
		expect(isStorageFailure(new Error("Database closed"))).toBe(true);
	});

	it("matches the WebKit quota and unknown storage errors", () => {
		for (const name of ["QuotaExceededError", "UnknownError"]) {
			const named = new Error("nope");

			named.name = name;
			expect(isStorageFailure(named)).toBe(true);
		}
	});

	it("matches a storage failure wrapped in another error", () => {
		const cause = new Error("nope");

		cause.name = "DBUnavailableError";

		expect(isStorageFailure(new Error("authorize failed", { cause }))).toBe(
			true,
		);
	});

	it("does not match unrelated errors", () => {
		expect(isStorageFailure(new Error("nope"))).toBe(false);
	});

	it("does not match a media error that is not about storage", () => {
		const named = new Error("nope");

		named.name = "InvalidStateError";
		expect(isStorageFailure(named)).toBe(false);
	});
});

describe("retryability", () => {
	it("retries while offline even for a terminal code", () => {
		offline(true);
		expect(retryability(new ColibriError({ code: "Forbidden" }))).toBe("retry");
	});

	it("gives up on a permission failure when online", () => {
		offline(false);

		expect(retryability(new ColibriError({ code: "Forbidden" }))).toBe(
			"terminal",
		);
	});

	it("retries a rate limit when online", () => {
		offline(false);

		expect(retryability(new ColibriError({ code: "RateLimited" }))).toBe(
			"retry",
		);
	});
});

describe("isRecordNotFound", () => {
	it("recognises the atproto error code", () => {
		expect(isRecordNotFound({ error: "RecordNotFound" })).toBe(true);
	});

	it("recognises the message the PDS returns", () => {
		expect(isRecordNotFound(new Error("Could not locate record: at://x"))).toBe(
			true,
		);
	});

	it("recognises a 404", () => {
		expect(isRecordNotFound({ status: 404 })).toBe(true);
	});

	it("does not treat a network failure as a missing record", () => {
		expect(isRecordNotFound(new TypeError("Failed to fetch"))).toBe(false);
	});

	it("does not treat an auth failure as a missing record", () => {
		expect(isRecordNotFound({ status: 401, error: "AuthRequired" })).toBe(
			false,
		);
	});
});

describe("classifyThrown gives every value a code", () => {
	it("never leaves a code undefined, which surfaces would hide", () => {
		const values: Array<unknown> = [
			new Error("boom"),
			new TypeError("Failed to fetch"),
			"canceled",
			42,
			null,
			undefined,
			{ status: 500 },
		];

		for (const value of values) {
			offline(false);
			expect(classifyThrown(value).code, String(value)).toBeTruthy();
		}
	});
});
