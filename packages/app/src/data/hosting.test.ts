import { afterEach, describe, expect, it, vi } from "vitest";
import {
	APP_HOST_RETURN_URL,
	checkHostAuthorizationNow,
	type HostAuthorization,
	HostSignInError,
	prepareExternalTab,
	toHostAuthorization,
	waitForHostAuthorization,
} from "./hosting";

afterEach(() => {
	vi.useRealTimers();
});

describe("host sign-in outcomes", () => {
	it("reads the AppView's answer", () => {
		expect(toHostAuthorization({ status: "pending" })).toEqual({
			status: "pending",
		});

		expect(toHostAuthorization({ status: "signedIn" })).toEqual({
			status: "signedIn",
		});

		expect(toHostAuthorization({ status: "somethingNew" })).toEqual({
			status: "pending",
		});

		expect(
			toHostAuthorization({ status: "done", community: "did:plc:owls" }),
		).toEqual({ status: "done", community: "did:plc:owls" });

		expect(
			toHostAuthorization({
				status: "failed",
				failure: "wrongAccount",
				signedInAs: "alex.example.com",
			}),
		).toEqual({
			status: "failed",
			failure: "wrongAccount",
			signedInAs: "alex.example.com",
		});

		expect(
			toHostAuthorization({ status: "failed", failure: "somethingNew" }),
		).toEqual({ status: "failed", failure: "failed" });
	});

	it("waits until the sign-in finishes", async () => {
		const answers: HostAuthorization[] = [
			{ status: "pending" },
			{ status: "done", community: "did:plc:owls" as never },
		];

		const source = {
			getCommunityHostAuthorization: vi.fn(
				async () => answers.shift() ?? { status: "pending" as const },
			),
		};

		await expect(
			waitForHostAuthorization(source, "request-1", { intervalMs: 5 }),
		).resolves.toEqual({ status: "done", community: "did:plc:owls" });

		expect(source.getCommunityHostAuthorization).toHaveBeenCalledWith(
			"request-1",
		);
	});

	it("reports the sign-in once while the AppView sets up the Space", async () => {
		const answers: HostAuthorization[] = [
			{ status: "pending" },
			{ status: "signedIn" },
			{ status: "signedIn" },
			{ status: "done", community: "did:plc:owls" as never },
		];

		const source = {
			getCommunityHostAuthorization: vi.fn(
				async () => answers.shift() ?? { status: "pending" as const },
			),
		};

		const onSignedIn = vi.fn();

		await expect(
			waitForHostAuthorization(source, "request-1", {
				intervalMs: 5,
				onSignedIn,
			}),
		).resolves.toEqual({ status: "done", community: "did:plc:owls" });

		expect(onSignedIn).toHaveBeenCalledTimes(1);
		expect(source.getCommunityHostAuthorization).toHaveBeenCalledTimes(4);
	});

	it("stops waiting when the user goes back", async () => {
		const controller = new AbortController();

		const source = {
			getCommunityHostAuthorization: async () => ({
				status: "pending" as const,
			}),
		};

		const waiting = waitForHostAuthorization(source, "request-1", {
			intervalMs: 5,
			signal: controller.signal,
		});

		controller.abort();

		await expect(waiting).rejects.toBeInstanceOf(HostSignInError);
	});
});

describe("native sign-in tab", () => {
	it("asks the AppView to return to the app", () => {
		const tab = prepareExternalTab(vi.fn(), true, vi.fn());

		expect(tab.returnTo).toBe(APP_HOST_RETURN_URL);
	});

	it("leaves the web tab on the default return page", () => {
		vi.stubGlobal("window", { open: () => null });

		const tab = prepareExternalTab(vi.fn(), false);

		vi.unstubAllGlobals();

		expect(tab.returnTo).toBeUndefined();
	});

	it("opens the sign-in in the system sheet", async () => {
		const open = vi.fn();
		const webAuth = vi.fn(async () => `${APP_HOST_RETURN_URL}?hostStatus=done`);

		prepareExternalTab(open, true, webAuth).go("https://pds.test/authorize");

		await vi.waitFor(() =>
			expect(webAuth).toHaveBeenCalledWith(
				"https://pds.test/authorize",
				"social.colibri",
			),
		);

		expect(open).not.toHaveBeenCalled();
	});

	it("falls back to the browser where the sheet is unavailable", async () => {
		const open = vi.fn();

		const webAuth = vi.fn(async () => {
			throw { code: "Unsupported", message: "no sheet" };
		});

		prepareExternalTab(open, true, webAuth).go("https://pds.test/authorize");

		await vi.waitFor(() =>
			expect(open).toHaveBeenCalledWith("https://pds.test/authorize"),
		);
	});

	it("checks the sign-in as soon as the sheet closes", async () => {
		const source = {
			getCommunityHostAuthorization: vi.fn(async () => ({
				status: "done" as const,
				community: "did:plc:owls" as never,
			})),
		};

		const waiting = waitForHostAuthorization(source, "request-1", {
			intervalMs: 60_000,
		});

		const webAuth = vi.fn(async () => {
			throw { code: "Cancelled", message: "closed" };
		});

		prepareExternalTab(vi.fn(), true, webAuth).go("https://pds.test/a");

		await expect(waiting).resolves.toEqual({
			status: "done",
			community: "did:plc:owls",
		});
	});

	it("checks the sign-in when the app link comes back", async () => {
		const source = {
			getCommunityHostAuthorization: vi.fn(async () => ({
				status: "failed" as const,
				failure: "cancelled" as const,
			})),
		};

		const waiting = waitForHostAuthorization(source, "request-1", {
			intervalMs: 60_000,
		});

		checkHostAuthorizationNow();

		await expect(waiting).resolves.toEqual({
			status: "failed",
			failure: "cancelled",
		});
	});
});
