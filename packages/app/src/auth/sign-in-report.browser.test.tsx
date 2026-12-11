import { createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuth } from "./auth";
import type { AuthOptions } from "./auth-types";
import {
	type FakeClientState,
	fakeClient,
	fakeLocation,
	memoryStorage,
} from "./testing";

const reportError = vi.hoisted(() =>
	vi.fn((err: unknown, _options?: unknown) => err),
);

vi.mock("../sentry/report", () => ({ reportError }));

let disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();

	disposers = [];
	reportError.mockClear();
});

const setup = (options: Partial<AuthOptions> = {}) => {
	const fake: FakeClientState = { calls: [] };
	const { load } = fakeClient(fake);

	return createRoot((dispose) => {
		disposers.push(dispose);

		return createAuth({
			native: false,
			loadClient: load,
			storage: memoryStorage(),
			session: memoryStorage(),
			location: fakeLocation("/app"),
			navigate: () => {},
			...options,
		});
	});
};

const signInReports = () => {
	return reportError.mock.calls.filter(
		([, options]) =>
			(options as { stage?: string } | undefined)?.stage === "sign-in-complete",
	);
};

describe("sign-in failure reports", () => {
	it("reports a failed code exchange with the provider host", async () => {
		const auth = setup({ native: true });

		await auth.init();

		await auth.completeCallback(
			new URLSearchParams("state=s&code=c&iss=https://pds.example.com"),
		);

		expect(auth.status()).toBe("signedOut");
		expect(auth.error()).toBeDefined();
		expect(signInReports()).toHaveLength(1);

		expect(signInReports()[0]?.[1]).toMatchObject({
			tags: {
				"signin.native": "true",
				"signin.host": "pds.example.com",
				"signin.oauth_error": "none",
			},
		});
	});

	it("reports an error the provider sent back", async () => {
		const auth = setup();

		await auth.init();

		await auth.completeCallback(
			new URLSearchParams("state=s&error=invalid_request&iss=nonsense"),
		);

		expect(signInReports()).toHaveLength(1);

		expect(signInReports()[0]?.[1]).toMatchObject({
			tags: {
				"signin.native": "false",
				"signin.host": "unknown",
				"signin.oauth_error": "invalid_request",
			},
		});
	});

	it("does not report a declined sign-in", async () => {
		const auth = setup();

		await auth.init();

		await auth.completeCallback(
			new URLSearchParams("state=s&error=access_denied"),
		);

		expect(auth.error()).toBeUndefined();
		expect(signInReports()).toHaveLength(0);
	});
});
