import { ColibriError } from "@colibri-social/lib";
import { describe, expect, it, vi } from "vitest";
import {
	createSessionHealth,
	endsSession,
	FAILURE_WINDOW_MS,
	METADATA_GRACE_MS,
	RESUME_GRACE_MS,
	type SessionHealthOptions,
} from "./session-health";

vi.mock("../sentry/report", () => ({ reportError: () => undefined }));

const deferred = () => {
	let resolve: () => void = () => {};
	let reject: (err: unknown) => void = () => {};

	const promise = new Promise<void>((done, fail) => {
		resolve = done;
		reject = fail;
	});

	return { promise, resolve, reject };
};

const settle = () => {
	return new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const setup = (options: SessionHealthOptions = {}) => {
	let now = 1_000_000;
	const refresh = vi.fn(() => Promise.resolve());
	const health = createSessionHealth(() => now, { refresh, ...options });

	return {
		health,
		refresh,
		advance: (ms: number) => {
			now += ms;
		},
	};
};

const unauthorized = () => {
	return new Response("", { status: 401 });
};

describe("session health", () => {
	it("refreshes before counting a rejection and ignores the burst that came before", async () => {
		const { health, refresh } = setup();

		for (let index = 0; index < 5; index++) {
			health.noteAuthFailure("AuthRequired");
		}

		expect(refresh).toHaveBeenCalledTimes(1);
		expect(health.dead()).toBe(false);
		await settle();
		expect(health.dead()).toBe(false);
	});

	it("does not count a space method rejecting the token", async () => {
		const { health, refresh } = setup();

		const rejected = () => {
			return new Response("", {
				status: 401,
				headers: {
					"www-authenticate": 'DPoP error="space_token_rejected"',
				},
			});
		};

		for (let index = 0; index < 4; index++) {
			await health.observe(
				"/xrpc/com.atproto.space.putRecord",
				Promise.resolve(rejected()),
			);

			await settle();
		}

		expect(refresh).not.toHaveBeenCalled();
		expect(health.dead()).toBe(false);
	});

	it("signs out when rejections continue after a successful refresh", async () => {
		const { health } = setup();

		health.noteAuthFailure("AuthRequired");
		await settle();
		health.noteAuthFailure("AuthRequired");
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(false);
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(true);
		expect(health.deadCode()).toBe("AuthRequired");
	});

	it("ignores rejections of requests sent before the refresh finished", async () => {
		const { health } = setup();
		const pending = [deferred(), deferred(), deferred(), deferred()];

		const requests = pending.map(({ promise }) =>
			health
				.observe(
					"https://pds.example/xrpc/app.example.get",
					promise.then(unauthorized),
				)
				.catch(() => undefined),
		);

		pending[0]?.resolve();
		await settle();

		for (const request of pending.slice(1)) request.resolve();

		await Promise.all(requests);
		expect(health.dead()).toBe(false);
	});

	it("never counts while the refresh keeps failing", async () => {
		const refresh = vi.fn(() =>
			Promise.reject(new ColibriError({ code: "Unreachable" })),
		);

		const { health } = setup({ refresh });

		for (let round = 0; round < 4; round++) {
			health.noteAuthFailure("AuthRequired");
			await settle();
		}

		expect(refresh).toHaveBeenCalledTimes(4);
		expect(health.dead()).toBe(false);
	});

	it("ignores rejections while offline", async () => {
		const { health, refresh } = setup({ online: () => false });

		health.noteAuthFailure("AuthRequired");
		await settle();

		for (let index = 0; index < 3; index++) {
			health.noteAuthFailure("AuthRequired");
		}

		expect(refresh).not.toHaveBeenCalled();
		expect(health.dead()).toBe(false);
	});

	it("holds off counting right after a wake", async () => {
		const { health, advance } = setup();

		health.noteAuthFailure("AuthRequired");
		await settle();
		health.noteResume();

		for (let index = 0; index < 3; index++) {
			health.noteAuthFailure("AuthRequired");
		}

		await settle();
		expect(health.dead()).toBe(false);
		advance(RESUME_GRACE_MS);
		health.noteAuthFailure("AuthRequired");
		await settle();

		for (let index = 0; index < 3; index++) {
			health.noteAuthFailure("AuthRequired");
		}

		expect(health.dead()).toBe(true);
	});

	it("refreshes again once the last refresh is older than the window", async () => {
		const { health, refresh, advance } = setup();

		health.noteAuthFailure("AuthRequired");
		await settle();
		advance(FAILURE_WINDOW_MS + 1);

		for (let index = 0; index < 3; index++) {
			health.noteAuthFailure("AuthRequired");
		}

		expect(refresh).toHaveBeenCalledTimes(2);
		expect(health.dead()).toBe(false);
	});

	it("still signs out at once on a revoked session", () => {
		const { health, refresh } = setup();

		health.noteAuthFailure("InvalidToken");
		expect(health.dead()).toBe(true);
		expect(refresh).not.toHaveBeenCalled();
	});

	it("counts without a refresh hook as before", () => {
		const health = createSessionHealth(() => 0, { online: () => true });

		health.noteAuthFailure("AuthRequired");
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(false);
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(true);
	});

	it("skips the refresh while the token is far from expiry and counts from there", async () => {
		const { health, refresh } = setup({
			refreshDue: () => Promise.resolve(false),
			online: () => true,
		});

		health.noteAuthFailure("AuthRequired");
		await settle();
		expect(refresh).not.toHaveBeenCalled();
		health.noteAuthFailure("AuthRequired");
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(false);
		health.noteAuthFailure("AuthRequired");
		expect(health.dead()).toBe(true);
	});

	it("keeps the session alive when a token refresh failed on the network", () => {
		const { health } = setup();

		const cause = new Error("token refresh failed", {
			cause: new ColibriError({ code: "Unreachable" }),
		});

		cause.name = "TokenRefreshError";
		health.noteSessionDeleted(cause);
		expect(health.dead()).toBe(false);
	});

	it("ends the session when a token refresh was refused", () => {
		const { health } = setup();
		const cause = new Error("The session was revoked");

		cause.name = "TokenRefreshError";
		health.noteSessionDeleted(cause);
		expect(health.dead()).toBe(true);
		expect(health.deadCode()).toBe("ExpiredToken");
	});

	it("reports a deleted session once, as a deletion", () => {
		const onDead = vi.fn();
		const onDeleted = vi.fn();
		const { health } = setup({ onDead, onDeleted });
		const cause = new Error("Refresh token replayed");

		cause.name = "TokenRefreshError";
		health.noteSessionDeleted(cause);
		expect(onDeleted).toHaveBeenCalledWith(cause);
		expect(onDead).not.toHaveBeenCalled();
		expect(health.dead()).toBe(true);
	});

	it("reports a session that died from rejections", () => {
		const onDead = vi.fn();
		const { health } = setup({ onDead });

		health.noteAuthFailure("InvalidToken");
		health.noteAuthFailure("InvalidToken");
		expect(onDead).toHaveBeenCalledTimes(1);
		expect(onDead).toHaveBeenCalledWith("InvalidToken");
	});

	it("ignores a deletion during sign-out", () => {
		const onDeleted = vi.fn();
		const { health } = setup({ onDeleted });

		health.suspend();
		health.noteSessionDeleted(new Error("The session was revoked"));
		expect(onDeleted).not.toHaveBeenCalled();
		expect(health.dead()).toBe(false);
	});

	it("ends the session when the sign-in server refuses a refresh", async () => {
		const { health, refresh } = setup();

		const refused = Object.assign(new Error("client_id does not match"), {
			error: "invalid_client_metadata",
			status: 400,
		});

		await health
			.observe("/xrpc/test", Promise.reject(refused))
			.catch(() => undefined);

		expect(refresh).not.toHaveBeenCalled();
		expect(health.dead()).toBe(true);
		expect(health.deadCode()).toBe("ExpiredToken");
	});

	it("keeps the session while the provider can't fetch our metadata", async () => {
		const { health, advance } = setup();

		const unreachable = Object.assign(new Error("Token request failed"), {
			error: "invalid_client_metadata",
			errorDescription:
				'Unable to obtain client metadata for "https://colibri.social/oauth-client-metadata-native.json"',
			status: 400,
		});

		for (let index = 0; index < 10; index++) {
			await health
				.observe("/xrpc/test", Promise.reject(unreachable))
				.catch(() => undefined);
		}

		expect(health.dead()).toBe(false);

		advance(METADATA_GRACE_MS - 1);
		health.noteAuthFailure("OAuthMetadataUnreachable");
		expect(health.dead()).toBe(false);

		advance(1);
		health.noteAuthFailure("OAuthMetadataUnreachable");
		expect(health.dead()).toBe(true);
		expect(health.deadCode()).toBe("ExpiredToken");
	});

	it("restarts the metadata grace window after a success", () => {
		const { health, advance } = setup();

		health.noteAuthFailure("OAuthMetadataUnreachable");
		advance(METADATA_GRACE_MS - 1);
		health.noteAuthSuccess();
		advance(1);
		health.noteAuthFailure("OAuthMetadataUnreachable");
		expect(health.dead()).toBe(false);

		advance(METADATA_GRACE_MS);
		health.noteAuthFailure("OAuthMetadataUnreachable");
		expect(health.dead()).toBe(true);
	});
});

describe("endsSession", () => {
	it.each([
		"InvalidToken",
		"ExpiredToken",
		"OAuthConfigRejected",
		"OAuthGrantExpired",
	] as const)("treats %s as a sign-out", (code) => {
		expect(endsSession(code)).toBe(true);
	});

	it.each([
		"AuthRequired",
		"OAuthMetadataUnreachable",
		"Unreachable",
		"Unexpected",
	] as const)("keeps %s reportable", (code) => {
		expect(endsSession(code)).toBe(false);
	});
});
