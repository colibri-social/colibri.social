import type { OAuthSession } from "@atproto/oauth-client-browser";
import { ColibriError } from "@colibri-social/lib";
import { describe, expect, it, vi } from "vitest";
import { FALLBACK_DATABASE, PRIMARY_DATABASE } from "./auth-helpers";
import type { LoadOAuthClient } from "./auth-types";
import { openSharedSession } from "./shared-session";
import {
	type FakeClientState,
	fakeClient,
	fakeLocation,
	fakeSession,
	memoryStorage,
} from "./testing";

const DID = "did:plc:alice";

const open = (
	state: Partial<FakeClientState>,
	seed: Record<string, string> = { sub: DID },
) => {
	const { load } = fakeClient({ calls: [], ...state });
	const loadClient = vi.fn<LoadOAuthClient>(load);
	const storage = memoryStorage(seed);

	const result = openSharedSession({
		loadClient,
		storage,
		location: fakeLocation("/docs/users/account/badges"),
	});

	return { result, loadClient, storage };
};

const sessionAnswering = (respond: () => Response) => {
	const fetchHandler = vi.fn(async () => respond());

	const stored = {
		...fakeSession(DID),
		fetchHandler,
	} as unknown as OAuthSession;

	return { stored, fetchHandler };
};

const request = {
	aud: "did:plc:labeler#atproto_labeler",
	lxm: "a.b.c",
	exp: 60,
};

describe("openSharedSession", () => {
	it("loads nothing without a saved account", async () => {
		const { result, loadClient } = open({}, {});

		await expect(result).resolves.toEqual({ status: "signedOut" });
		expect(loadClient).not.toHaveBeenCalled();
	});

	it("opens the app's session with the app's client", async () => {
		const { result, loadClient } = open({ stored: fakeSession(DID) });

		await expect(result).resolves.toMatchObject({
			status: "signedIn",
			session: { did: DID },
		});

		expect(loadClient.mock.calls[0]?.[0]).toMatchObject({
			clientId: "https://colibri.social/oauth-client-metadata.json",
			database: PRIMARY_DATABASE,
		});
	});

	it("reads the fallback storage when the app uses it", async () => {
		const { result, loadClient } = open(
			{ stored: fakeSession(DID) },
			{ sub: DID, "colibri:oauth-storage-fallback": "1" },
		);

		await result;

		expect(loadClient.mock.calls[0]?.[0].database).toBe(FALLBACK_DATABASE);
	});

	it("keeps the saved account when the session is gone", async () => {
		const { result, storage } = open({
			restoreError: new ColibriError({ code: "InvalidToken" }),
		});

		await expect(result).resolves.toEqual({ status: "signedOut" });
		expect(storage.getItem("sub")).toBe(DID);
	});

	it("reports an unreachable server", async () => {
		const { result } = open({
			restoreError: new ColibriError({ code: "Unreachable" }),
		});

		await expect(result).resolves.toEqual({ status: "unreachable" });
	});

	it("mints a service token through the account's server", async () => {
		const { stored, fetchHandler } = sessionAnswering(
			() => new Response(JSON.stringify({ token: "jwt" })),
		);

		const result = await open({ stored }).result;

		if (result.status !== "signedIn") throw new Error("not signed in");

		await expect(result.session.serviceAuth(request)).resolves.toBe("jwt");

		expect(fetchHandler).toHaveBeenCalledWith(
			"/xrpc/com.atproto.server.getServiceAuth?aud=did%3Aplc%3Alabeler%23atproto_labeler&lxm=a.b.c&exp=60",
		);
	});

	it("rejects an answer without a token", async () => {
		const { stored } = sessionAnswering(() => new Response("{}"));
		const result = await open({ stored }).result;

		if (result.status !== "signedIn") throw new Error("not signed in");

		await expect(result.session.serviceAuth(request)).rejects.toMatchObject({
			code: "MalformedResponse",
		});
	});
});
