import type { OAuthSession } from "@atproto/oauth-client-browser";
import { ColibriError } from "@colibri-social/lib";
import { createComputed, createRoot } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResumeEnvironment } from "../data/resume";
import { createAuth } from "./auth";
import {
	GRANT_REFRESH_AFTER_MS,
	NEAR_EXPIRY_MS,
	REFRESH_LEAD_MS,
} from "./auth-helpers";
import type { AuthOptions, LoadOAuthClient } from "./auth-types";
import {
	expandedScope,
	type FakeClientState,
	FULL_SCOPE,
	fakeClient,
	fakeLocation,
	fakeSession,
	memoryStorage,
} from "./testing";

const DID = "did:plc:alice";

let disposers: Array<() => void> = [];

afterEach(() => {
	for (const dispose of disposers) dispose();

	disposers = [];
	vi.unstubAllGlobals();
});

const setup = (
	state: Partial<FakeClientState>,
	options: Partial<AuthOptions> = {},
) => {
	const fake: FakeClientState = { calls: [], ...state };
	const { load } = fakeClient(fake);
	const navigate = vi.fn<(path: string) => void>();
	const storage = options.storage ?? memoryStorage();
	const session = options.session ?? memoryStorage();

	const auth = createRoot((dispose) => {
		disposers.push(dispose);

		return createAuth({
			native: false,
			loadClient: load,
			storage,
			session,
			location: fakeLocation("/app"),
			navigate,
			...options,
		});
	});

	return { auth, fake, navigate, storage, session };
};

const stubResolve = (did: string | undefined) => {
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: string) => {
			if (input.includes("com.atproto.identity.resolveHandle")) {
				return did
					? new Response(JSON.stringify({ did }), { status: 200 })
					: new Response(
							JSON.stringify({
								error: "InvalidRequest",
								message: "Unable to resolve",
							}),
							{ status: 400 },
						);
			}

			return new Response("", { status: 404 });
		}),
	);
};

describe("createAuth", () => {
	it("stays signed out without a saved account", async () => {
		const { auth } = setup({});

		expect(auth.status()).toBe("loading");
		await auth.init();
		expect(auth.status()).toBe("signedOut");
		expect(auth.agent()).toBeUndefined();
	});

	it("restores the saved account", async () => {
		const { auth, fake } = setup(
			{ stored: fakeSession(DID) },
			{ storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();
		expect(auth.status()).toBe("signedIn");
		expect(auth.did()).toBe(DID);
		expect(fake.calls.map((call) => call.method)).toContain("restore");
	});

	it("asks to sign in again when the saved account was revoked", async () => {
		const storage = memoryStorage({ sub: DID });

		const { auth } = setup(
			{
				restoreError: new ColibriError({ code: "InvalidToken" }),
			},
			{ storage },
		);

		await auth.init();
		expect(auth.status()).toBe("signedOut");
		expect(auth.error()?.code).toBe("InvalidToken");
		expect(storage.getItem("sub")).toBeNull();
	});

	it("finishes a web sign-in and returns to the saved path", async () => {
		const session = memoryStorage({ "colibri:return-to": "/app/inbox" });

		const { auth, navigate } = setup(
			{ callbackSession: fakeSession(DID) },
			{
				session,
				location: fakeLocation("/app/login", { hash: "#state=s&code=c&iss=x" }),
			},
		);

		await auth.init();
		expect(auth.status()).toBe("signedIn");
		expect(navigate).toHaveBeenLastCalledWith("/app/inbox");
		expect(session.getItem("colibri:return-to")).toBeNull();
	});

	it("leaves for the badge docs without opening the app", async () => {
		const session = memoryStorage({
			"colibri:return-to": "/docs/users/account/badges#claim-your-badge",
		});

		const leave = vi.fn<(path: string) => void>();

		const { auth, navigate, storage } = setup(
			{ callbackSession: fakeSession(DID) },
			{
				session,
				leave,
				location: fakeLocation("/app/login", { hash: "#state=s&code=c&iss=x" }),
			},
		);

		await auth.init();

		expect(leave).toHaveBeenCalledExactlyOnceWith(
			"/docs/users/account/badges#claim-your-badge",
		);

		expect(auth.status()).toBe("completing");
		expect(navigate).not.toHaveBeenCalledWith("/app");
		expect(storage.getItem("sub")).toBe(DID);
		expect(session.getItem("colibri:return-to")).toBeNull();
	});

	it.each([
		"/docs/users/voice",
		"/docs/users/account/badges/../voice",
		"//evil.example/docs/users/account/badges#claim-your-badge",
		"https://evil.example",
	])("ignores the return target %s", async (target) => {
		const leave = vi.fn<(path: string) => void>();

		const { auth, navigate } = setup(
			{ callbackSession: fakeSession(DID) },
			{
				session: memoryStorage({ "colibri:return-to": target }),
				leave,
				location: fakeLocation("/app/login", { hash: "#state=s&code=c&iss=x" }),
			},
		);

		await auth.init();
		expect(leave).not.toHaveBeenCalled();
		expect(navigate).toHaveBeenLastCalledWith("/app");
	});

	it("treats a declined sign-in as no error", async () => {
		const { auth } = setup(
			{},
			{
				location: fakeLocation("/app/login", {
					search: "?state=s&error=access_denied",
				}),
			},
		);

		await auth.init();
		expect(auth.status()).toBe("signedOut");
		expect(auth.error()).toBeUndefined();
	});

	it("reports a username that doesn't exist", async () => {
		stubResolve(undefined);

		const { auth, fake } = setup({});

		await auth.init();
		await auth.signIn("nobody.example");
		expect(auth.error()?.code).toBe("HandleNotFound");
		expect(auth.phase()).toBeUndefined();
		expect(fake.calls.some((call) => call.method === "signIn")).toBe(false);
	});

	it("hands off to the account provider with the resolved account", async () => {
		stubResolve(DID);

		const { auth, fake, session } = setup(
			{},
			{ location: fakeLocation("/app/c/did:plc:space") },
		);

		await auth.init();
		void auth.signIn("@Alice.example");
		await vi.waitFor(() => expect(auth.phase()).toBe("redirecting"));

		const call = fake.calls.find((entry) => entry.method === "signIn");

		expect(call?.input).toBe(DID);

		expect(String((call?.options as { scope: string }).scope)).toContain(
			"include:social.colibri.beta.permissionAccount",
		);

		expect(session.getItem("colibri:return-to")).toBe("/app/c/did:plc:space");
	});

	it("hands off to a provider without Spaces support like any other", async () => {
		stubResolve(DID);

		const { auth, fake } = setup({});

		await auth.init();
		void auth.signIn("alice.example");
		await vi.waitFor(() => expect(auth.phase()).toBe("redirecting"));
		expect(auth.error()).toBeUndefined();

		expect(fake.calls.find((call) => call.method === "signIn")?.input).toBe(
			DID,
		);
	});

	it("creates an account with any provider", async () => {
		const { auth, fake } = setup({});

		await auth.init();
		void auth.signIn("https://signup.example", { create: true });

		await vi.waitFor(() =>
			expect(fake.calls.some((call) => call.method === "signIn")).toBe(true),
		);

		expect(auth.error()).toBeUndefined();
	});

	it("opens the native sign-in sheet and finishes inline", async () => {
		stubResolve(DID);

		const webAuth = vi.fn(
			async () => "social.colibri:/oauth/callback?state=s&code=c&iss=x",
		);

		const { auth, fake, navigate } = setup(
			{ callbackSession: fakeSession(DID) },
			{ native: true, webAuth },
		);

		await auth.init();
		await auth.signIn("alice.example");

		expect(webAuth).toHaveBeenCalledWith(
			"https://pds.example/authorize",
			"social.colibri",
		);

		expect(fake.calls.some((call) => call.method === "callback")).toBe(true);
		expect(auth.status()).toBe("signedIn");
		expect(navigate).toHaveBeenLastCalledWith("/app");
	});

	it("exchanges a callback code once when it arrives twice", async () => {
		const { auth, fake } = setup({ callbackSession: fakeSession(DID) });

		await auth.init();

		const params = new URLSearchParams("state=s&code=c&iss=x");

		await Promise.all([
			auth.completeCallback(params),
			auth.completeCallback(params),
		]);

		const exchanges = fake.calls.filter((call) => call.method === "callback");

		expect(exchanges).toHaveLength(1);
		expect(auth.status()).toBe("signedIn");
	});

	it("stays quiet when the native sheet is cancelled", async () => {
		stubResolve(DID);

		const webAuth = vi.fn(async () => {
			throw { code: "Cancelled", message: "cancelled" };
		});

		const { auth } = setup({}, { native: true, webAuth });

		await auth.init();
		await auth.signIn("alice.example");
		expect(auth.error()).toBeUndefined();
		expect(auth.phase()).toBeUndefined();
		expect(auth.status()).toBe("signedOut");
	});

	it("falls back to the browser where the native sheet isn't available", async () => {
		stubResolve(DID);

		const openBrowser = vi.fn();

		const webAuth = vi.fn(async () => {
			throw { code: "Unsupported", message: "unsupported" };
		});

		const { auth } = setup({}, { native: true, webAuth, openBrowser });

		await auth.init();
		await auth.signIn("alice.example");
		expect(openBrowser).toHaveBeenCalledWith("https://pds.example/authorize");
		expect(auth.phase()).toBe("browser");
		expect(auth.error()).toBeUndefined();
	});

	it("offers the browser while the native sheet is still open", async () => {
		stubResolve(DID);

		const openBrowser = vi.fn();
		const cancelWebAuth = vi.fn(async () => {});
		let cancelSheet = () => {};

		const webAuth = vi.fn(
			() =>
				new Promise<string>((_, reject) => {
					cancelSheet = () => reject({ code: "Cancelled", message: "" });
				}),
		);

		const { auth } = setup(
			{},
			{ native: true, webAuth, cancelWebAuth, openBrowser },
		);

		await auth.init();
		void auth.signIn("alice.example");
		await vi.waitFor(() => expect(auth.phase()).toBe("browser"));
		expect(auth.signInUrl()).toBe("https://pds.example/authorize");
		expect(openBrowser).not.toHaveBeenCalled();

		auth.openSignInInBrowser();
		expect(cancelWebAuth).toHaveBeenCalledOnce();
		expect(openBrowser).toHaveBeenCalledWith("https://pds.example/authorize");

		cancelSheet();
		await Promise.resolve();
		expect(auth.phase()).toBe("browser");
		expect(auth.error()).toBeUndefined();
	});

	it("falls back to the browser when the native sheet fails", async () => {
		stubResolve(DID);

		const openBrowser = vi.fn();

		const webAuth = vi.fn(async () => {
			throw { code: "Failed", message: "No active connection" };
		});

		const { auth } = setup(
			{},
			{ native: true, webAuth, openBrowser, cancelWebAuth: async () => {} },
		);

		await auth.init();
		await auth.signIn("alice.example");
		expect(openBrowser).toHaveBeenCalledWith("https://pds.example/authorize");
		expect(auth.phase()).toBe("browser");
		expect(auth.error()).toBeUndefined();
	});

	it("closes the native sheet when sign-in is cancelled", async () => {
		stubResolve(DID);

		const cancelWebAuth = vi.fn(async () => {});
		const webAuth = vi.fn(() => new Promise<string>(() => {}));
		const { auth } = setup({}, { native: true, webAuth, cancelWebAuth });

		await auth.init();
		void auth.signIn("alice.example");
		await vi.waitFor(() => expect(auth.phase()).toBe("browser"));
		auth.cancelSignIn();
		expect(cancelWebAuth).toHaveBeenCalledOnce();
		expect(auth.phase()).toBeUndefined();
	});

	it("expires after a rejected token and recovers on sign-in", async () => {
		const { auth } = setup(
			{ stored: fakeSession(DID), callbackSession: fakeSession(DID) },
			{ storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();
		auth.onAuthFailure("ExpiredToken");
		expect(auth.status()).toBe("expired");
		expect(auth.expiredCode()).toBe("ExpiredToken");
		await auth.completeCallback(new URLSearchParams("state=s&code=c&iss=x"));
		expect(auth.status()).toBe("signedIn");
	});

	it("checks the token first and then needs three soft failures inside a minute to expire", async () => {
		const { auth } = setup(
			{ stored: fakeSession(DID) },
			{ storage: memoryStorage({ sub: DID }), resumeEnvironment: null },
		);

		await auth.init();
		auth.onAuthFailure("AuthRequired");
		auth.onAuthFailure("AuthRequired");
		auth.onAuthFailure("AuthRequired");
		expect(auth.status()).toBe("signedIn");
		await new Promise((resolve) => setTimeout(resolve, 0));
		auth.onAuthFailure("AuthRequired");
		auth.onAuthFailure("AuthRequired");
		expect(auth.status()).toBe("signedIn");
		auth.onAuthFailure("AuthRequired");
		expect(auth.status()).toBe("expired");
	});

	it("lists missing access and asks again with the same account", async () => {
		stubResolve(DID);

		const { auth, fake } = setup(
			{ stored: fakeSession(DID, "atproto") },
			{ storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();
		expect(auth.missingScopes().length).toBeGreaterThan(0);
		void auth.reauthorize();

		await vi.waitFor(() =>
			expect(fake.calls.some((call) => call.method === "signIn")).toBe(true),
		);

		expect(fake.calls.find((call) => call.method === "signIn")?.input).toBe(
			DID,
		);
	});

	it("signs out, revokes and goes back to sign-in", async () => {
		const storage = memoryStorage({ sub: DID });
		const onSignedOut = vi.fn();

		const { auth, fake, navigate } = setup(
			{ stored: fakeSession(DID) },
			{ storage, onSignedOut },
		);

		await auth.init();
		await auth.signOut();
		expect(fake.calls.at(-1)).toEqual({ method: "revoke", input: DID });
		expect(auth.status()).toBe("signedOut");
		expect(storage.getItem("sub")).toBeNull();
		expect(navigate).toHaveBeenLastCalledWith("/app/login");
		expect(onSignedOut).toHaveBeenCalled();
	});

	it("signs out of a saved account while startup hangs", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };
		const storage = memoryStorage({ sub: DID });

		const { auth, navigate } = setup(
			{},
			{
				loadClient: hangingOnce(fake),
				startupTimeoutMs: 50,
				reconnectBaseMs: 10_000,
				storage,
			},
		);

		await auth.init();
		expect(auth.status()).toBe("offline");
		expect(auth.hasStoredAccount()).toBe(true);

		await auth.signOut();
		expect(auth.status()).toBe("signedOut");
		expect(auth.hasStoredAccount()).toBe(false);
		expect(navigate).toHaveBeenLastCalledWith("/app/login");
	});

	it("runs the sign-out cleanup before revoking", async () => {
		const { auth, fake } = setup(
			{ stored: fakeSession(DID) },
			{ storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();

		let revokedBeforeCleanup: boolean | undefined;

		await auth.signOut({
			beforeSignOut: async () => {
				revokedBeforeCleanup = fake.calls.some(
					(call) => call.method === "revoke",
				);
			},
		});

		expect(revokedBeforeCleanup).toBe(false);
		expect(fake.calls.at(-1)).toEqual({ method: "revoke", input: DID });
	});

	it("stops waiting for a stuck sign-out cleanup", async () => {
		const { auth, fake } = setup(
			{ stored: fakeSession(DID) },
			{ storage: memoryStorage({ sub: DID }), beforeSignOutTimeoutMs: 30 },
		);

		await auth.init();
		await auth.signOut({ beforeSignOut: () => new Promise(() => {}) });
		expect(fake.calls.at(-1)).toEqual({ method: "revoke", input: DID });
		expect(auth.status()).toBe("signedOut");
	});
});

const hangingOnce = (state: FakeClientState, settle?: () => Promise<never>) => {
	const { client } = fakeClient(state);
	let attempts = 0;

	const loadClient: LoadOAuthClient = async () => {
		attempts += 1;

		if (attempts > 1) return client;

		return {
			...client,
			init: () => settle?.() ?? new Promise<never>(() => {}),
		};
	};

	return loadClient;
};

describe("startup", () => {
	it("stays in the app offline when restoring hangs, then reconnects", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };

		const { auth } = setup(
			{},
			{
				loadClient: hangingOnce(fake),
				startupTimeoutMs: 50,
				reconnectBaseMs: 20,
				storage: memoryStorage({ sub: DID }),
			},
		);

		await auth.init();
		expect(auth.status()).toBe("offline");
		expect(auth.startupError()).toBeUndefined();
		expect(auth.did()).toBe(DID);
		await expect.poll(() => auth.status()).toBe("signedIn");
		expect(auth.did()).toBe(DID);
	});

	it("ignores a restore that finishes after the deadline", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };

		const late = () => {
			return new Promise<never>((_, reject) =>
				setTimeout(() => reject(new Error("too late")), 120),
			);
		};

		const { auth } = setup(
			{},
			{
				loadClient: hangingOnce(fake, late),
				startupTimeoutMs: 40,
				reconnectBaseMs: 10_000,
				storage: memoryStorage({ sub: DID }),
			},
		);

		await auth.init();
		expect(auth.status()).toBe("offline");
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(auth.status()).toBe("offline");
		expect(fake.calls.some((call) => call.method === "restore")).toBe(false);
	});

	it("holds requests until the saved sign-in restores", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };
		const { client } = fakeClient(fake);
		let finishInit = () => {};

		const { auth } = setup(
			{},
			{
				loadClient: async () => ({
					...client,
					init: () =>
						new Promise<undefined>((resolve) => {
							finishInit = () => resolve(undefined);
						}),
				}),
				storage: memoryStorage({ sub: DID }),
			},
		);

		const starting = auth.init();

		await expect.poll(() => auth.status()).toBe("resuming");

		const held = auth.agent();

		expect(held?.did).toBe(DID);
		finishInit();
		await starting;
		expect(auth.status()).toBe("signedIn");
		expect(auth.agent()).toBe(held);
	});

	it("turns an unexpected startup error into a failure", async () => {
		const { auth } = setup(
			{},
			{
				navigate: () => {
					throw new Error("navigation blocked");
				},
				location: fakeLocation("/app/login", {
					hash: "#state=s&code=c&iss=x",
				}),
			},
		);

		await auth.init();
		expect(auth.status()).toBe("failed");
		expect(auth.startupError()?.code).toBe("Unexpected");
	});
});

const COMMUNITY = "social.colibri.beta.permissionCommunity";
const GET_CATALOG = "social.colibri.beta.emoji.getCatalog";
const LIST_BANS = "social.colibri.beta.community.listBans";
const CALLBACK = new URLSearchParams("state=s&code=c&iss=x");

const scopeSetup = (
	scope: string,
	options: Partial<AuthOptions> & { callbackScope?: string } = {},
) => {
	const { callbackScope, ...rest } = options;

	return setup(
		{
			stored: fakeSession(DID, scope),
			callbackSession: fakeSession(DID, callbackScope ?? scope),
		},
		{
			storage: memoryStorage({ sub: DID }),
			resumeEnvironment: null,
			appVersion: "1.0.0",
			...rest,
		},
	);
};

const reapprove = async (
	auth: ReturnType<typeof setup>["auth"],
	fake: FakeClientState,
) => {
	stubResolve(DID);
	void auth.reauthorize();

	await vi.waitFor(() =>
		expect(fake.calls.some((call) => call.method === "signIn")).toBe(true),
	);

	await auth.completeCallback(CALLBACK);
};

describe("scope notice", () => {
	it("shows a notice and no gate for a method missing from an approved set", async () => {
		const { auth } = scopeSetup(expandedScope({ omitMethods: [GET_CATALOG] }));

		await auth.init();
		expect(auth.missingScopes()).toEqual([]);

		expect(auth.scopeNotice()).toEqual({
			methods: [GET_CATALOG],
			features: ["Custom emoji"],
		});
	});

	it("keeps the gate and no notice when a whole set is missing", async () => {
		const { auth } = scopeSetup(expandedScope({ omitSets: [COMMUNITY] }));

		await auth.init();
		expect(auth.missingScopes()).toEqual([COMMUNITY]);
		expect(auth.scopeNotice()).toBeUndefined();
	});

	it("turns a rejected call into a notice without the gate", async () => {
		const { auth } = scopeSetup(FULL_SCOPE);

		await auth.init();
		expect(auth.scopeNotice()).toBeUndefined();
		auth.health.noteScopesRejected(LIST_BANS);
		expect(auth.missingScopes()).toEqual([]);

		expect(auth.scopeNotice()).toEqual({
			methods: [LIST_BANS],
			features: ["Communities & channels"],
		});
	});

	it("shows a generic notice for a rejection outside Colibri's own access", async () => {
		const { auth } = scopeSetup(FULL_SCOPE);

		await auth.init();
		auth.health.noteScopesRejected("com.atproto.space.putRecord");
		expect(auth.scopeNotice()).toEqual({ methods: [""], features: [] });
		auth.health.noteScopesRejected();
		expect(auth.scopeNotice()?.methods).toEqual([""]);
	});

	it("ignores a rejection without a method once one with a method is known", async () => {
		const { auth } = scopeSetup(FULL_SCOPE);

		await auth.init();
		auth.health.noteScopesRejected(LIST_BANS);
		auth.health.noteScopesRejected();
		expect(auth.scopeNotice()?.methods).toEqual([LIST_BANS]);
	});

	it("stays dismissed for the session until something new is missing", async () => {
		const { auth } = scopeSetup(expandedScope({ omitMethods: [GET_CATALOG] }));

		await auth.init();
		auth.dismissScopeNotice();
		expect(auth.scopeNotice()).toBeUndefined();
		auth.health.noteScopesRejected(LIST_BANS);
		expect(auth.scopeNotice()?.methods).toEqual([LIST_BANS]);
	});

	it("asks again with the same account from the notice", async () => {
		const { auth, fake } = scopeSetup(
			expandedScope({ omitMethods: [GET_CATALOG] }),
			{ callbackScope: expandedScope() },
		);

		await auth.init();
		await reapprove(auth, fake);

		expect(fake.calls.find((call) => call.method === "signIn")?.input).toBe(
			DID,
		);

		expect(auth.scopeNotice()).toBeUndefined();
	});
});

describe("scope prompt loop guard", () => {
	it("pauses a method still missing right after approval until the app updates", async () => {
		const storage = memoryStorage({ sub: DID });
		const stale = expandedScope({ omitMethods: [GET_CATALOG] });
		const { auth, fake } = scopeSetup(stale, { storage });

		await auth.init();
		await reapprove(auth, fake);
		expect(auth.status()).toBe("signedIn");
		expect(auth.scopeNotice()).toBeUndefined();

		expect(
			JSON.parse(storage.getItem("colibri:scope-prompt-paused") ?? ""),
		).toEqual({
			version: "1.0.0",
			methods: [GET_CATALOG],
		});

		const sameVersion = scopeSetup(stale, { storage });

		await sameVersion.auth.init();
		expect(sameVersion.auth.scopeNotice()).toBeUndefined();

		const nextVersion = scopeSetup(stale, { storage, appVersion: "1.1.0" });

		await nextVersion.auth.init();
		expect(nextVersion.auth.scopeNotice()?.methods).toEqual([GET_CATALOG]);
		expect(storage.getItem("colibri:scope-prompt-paused")).toBeNull();
	});

	it("pauses a method rejected again right after approval", async () => {
		const storage = memoryStorage({ sub: DID });
		const { auth, fake } = scopeSetup(FULL_SCOPE, { storage });

		await auth.init();
		auth.health.noteScopesRejected(LIST_BANS);
		await reapprove(auth, fake);
		expect(auth.scopeNotice()).toBeUndefined();
		auth.health.noteScopesRejected(LIST_BANS);
		expect(auth.scopeNotice()).toBeUndefined();
		expect(storage.getItem("colibri:scope-prompt-paused")).toContain(LIST_BANS);
	});

	it("keeps prompting for methods that were not part of the approval", async () => {
		const { auth, fake } = scopeSetup(FULL_SCOPE);

		await auth.init();
		await reapprove(auth, fake);
		auth.health.noteScopesRejected(LIST_BANS);
		expect(auth.scopeNotice()?.methods).toEqual([LIST_BANS]);
	});
});

const fakeResume = () => {
	const document = new EventTarget();
	const window = new EventTarget();
	let visible = true;
	let now = 0;

	const environment: ResumeEnvironment = {
		document,
		window,
		visible: () => visible,
		now: () => now,
	};

	const awayFor = (ms: number) => {
		visible = false;
		document.dispatchEvent(new Event("visibilitychange"));
		now += ms;
		visible = true;
		document.dispatchEvent(new Event("visibilitychange"));
	};

	const hide = () => {
		visible = false;
		document.dispatchEvent(new Event("visibilitychange"));
	};

	const show = () => {
		visible = true;
		document.dispatchEvent(new Event("visibilitychange"));
	};

	return { environment, awayFor, hide, show };
};

const refreshingSession = (
	scopes: { current: string },
	expiry: { inMs?: number } = {},
) => {
	const forced: boolean[] = [];

	const session = {
		...fakeSession(DID),
		getTokenInfo: async (force: boolean) => {
			forced.push(force);

			const expiresAt =
				expiry.inMs === undefined
					? undefined
					: new Date(Date.now() + expiry.inMs);

			return { scope: scopes.current, expiresAt };
		},
	} as unknown as OAuthSession;

	return { session, forced };
};

describe("grant refresh", () => {
	it("re-reads the grant on resume and drops a notice the new grant covers", async () => {
		const scopes = { current: expandedScope({ omitMethods: [GET_CATALOG] }) };
		const { session, forced } = refreshingSession(scopes);
		const resume = fakeResume();

		const { auth } = setup(
			{ stored: session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();
		expect(forced).toEqual([false]);
		expect(auth.scopeNotice()?.methods).toEqual([GET_CATALOG]);

		resume.awayFor(GRANT_REFRESH_AFTER_MS - 1);
		expect(forced).toEqual([false]);

		scopes.current = expandedScope();
		resume.awayFor(GRANT_REFRESH_AFTER_MS);
		await vi.waitFor(() => expect(auth.scopeNotice()).toBeUndefined());
		expect(forced).toEqual([false, false]);
	});

	it("forces a token refresh on resume when the access token is about to expire", async () => {
		const scopes = { current: FULL_SCOPE };
		const expiry = { inMs: NEAR_EXPIRY_MS + 60_000 };
		const { session, forced } = refreshingSession(scopes, expiry);
		const resume = fakeResume();

		const { auth } = setup(
			{ stored: session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();
		expect(forced).toEqual([false]);

		expiry.inMs = NEAR_EXPIRY_MS - 60_000;
		resume.awayFor(GRANT_REFRESH_AFTER_MS);
		await vi.waitFor(() => expect(forced).toEqual([false, false, true]));
	});

	it("reads the stored grant on resume without refreshing a token that is still fresh", async () => {
		const scopes = { current: FULL_SCOPE };

		const { session, forced } = refreshingSession(scopes, {
			inMs: NEAR_EXPIRY_MS + 60_000,
		});

		const resume = fakeResume();

		const { auth } = setup(
			{ stored: session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(forced).toEqual([false]);

		resume.awayFor(GRANT_REFRESH_AFTER_MS);
		await vi.waitFor(() => expect(forced).toEqual([false, false]));
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(forced).toEqual([false, false]);
	});

	it("clears rejections once a refreshed grant differs", async () => {
		const scopes = { current: FULL_SCOPE };
		const { session } = refreshingSession(scopes);
		const resume = fakeResume();

		const { auth } = setup(
			{ stored: session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();
		auth.health.noteScopesRejected(LIST_BANS);
		expect(auth.scopeNotice()?.methods).toEqual([LIST_BANS]);
		scopes.current = expandedScope();
		resume.awayFor(GRANT_REFRESH_AFTER_MS);
		await vi.waitFor(() => expect(auth.scopeNotice()).toBeUndefined());
	});

	it("stops refreshing after sign-out", async () => {
		const scopes = { current: FULL_SCOPE };
		const { session, forced } = refreshingSession(scopes);
		const resume = fakeResume();

		const { auth } = setup(
			{ stored: session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();
		expect(forced).toEqual([false]);
		await auth.signOut();
		resume.awayFor(GRANT_REFRESH_AFTER_MS);
		expect(forced).toEqual([false]);
	});
});

const sleepingSession = (expiresInMs: number) => {
	const forced: boolean[] = [];

	const fetchHandler = vi.fn(
		async (_url: string, _init: RequestInit) =>
			new Response("{}", { status: 200 }),
	);

	const session = {
		...fakeSession(DID),
		fetchHandler,
		getTokenInfo: async (force: boolean) => {
			forced.push(force);

			return {
				scope: FULL_SCOPE,
				expiresAt: new Date(Date.now() + expiresInMs),
			};
		},
	} as unknown as OAuthSession;

	return { session, fetchHandler, forced };
};

const tick = () => {
	return new Promise((resolve) => setTimeout(resolve, 20));
};

describe("refresh while hidden", () => {
	const signedIn = async (expiresInMs: number) => {
		const sleeping = sleepingSession(expiresInMs);
		const resume = fakeResume();

		const { auth } = setup(
			{ stored: sleeping.session },
			{
				storage: memoryStorage({ sub: DID }),
				resumeEnvironment: resume.environment,
			},
		);

		await auth.init();

		return { ...sleeping, resume, auth };
	};

	it("holds a request that would refresh the token until the page is visible", async () => {
		const { auth, resume, fetchHandler } = await signedIn(
			REFRESH_LEAD_MS - 1_000,
		);

		resume.hide();

		const pending = auth.agent()?.fetchHandler("/xrpc/test", {});

		await tick();
		expect(fetchHandler).not.toHaveBeenCalled();

		resume.show();

		await expect(pending).resolves.toBeInstanceOf(Response);
		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});

	it("sends a request at once while hidden when the token is fresh", async () => {
		const { auth, resume, fetchHandler } = await signedIn(
			REFRESH_LEAD_MS + 60_000,
		);

		resume.hide();

		await expect(
			auth.agent()?.fetchHandler("/xrpc/test", {}),
		).resolves.toBeInstanceOf(Response);

		expect(fetchHandler).toHaveBeenCalledTimes(1);
	});

	it("drops a held request when it is aborted", async () => {
		const { auth, resume, fetchHandler } = await signedIn(
			REFRESH_LEAD_MS - 1_000,
		);

		const controller = new AbortController();

		resume.hide();

		const pending = auth
			.agent()
			?.fetchHandler("/xrpc/test", { signal: controller.signal });

		controller.abort(new Error("cancelled"));

		await expect(pending).rejects.toThrow("cancelled");

		resume.show();
		await tick();
		expect(fetchHandler).not.toHaveBeenCalled();
	});

	it("defers a refresh after a rejection until the page is visible", async () => {
		const { auth, resume, forced } = await signedIn(NEAR_EXPIRY_MS - 60_000);

		forced.length = 0;
		resume.hide();
		auth.health.noteAuthFailure("AuthRequired");

		await tick();
		expect(forced).not.toContain(true);

		resume.show();

		await vi.waitFor(() => expect(forced).toContain(true));
	});
});

const statusHistory = (auth: ReturnType<typeof setup>["auth"]) => {
	const seen: string[] = [];

	createRoot((dispose) => {
		disposers.push(dispose);
		createComputed(() => seen.push(auth.status()));
	});

	return seen;
};

const capturingLoad = (state: FakeClientState) => {
	const { client } = fakeClient(state);

	const captured: {
		onSessionDeleted?: (sub: string, cause: unknown) => void;
	} = {};

	const loadClient: LoadOAuthClient = async (options) => {
		captured.onSessionDeleted = options.onSessionDeleted;

		return client;
	};

	return { loadClient, captured };
};

describe("offline launch", () => {
	it("opens from this device with a saved account and no network", async () => {
		const storage = memoryStorage({ sub: DID });

		const { auth, fake } = setup(
			{ restoreError: new ColibriError({ code: "Offline" }) },
			{ storage },
		);

		const seen = statusHistory(auth);

		await auth.init();
		expect(auth.status()).toBe("offline");
		expect(seen).not.toContain("signedOut");
		expect(auth.did()).toBe(DID);
		expect(auth.error()).toBeUndefined();
		expect(storage.getItem("sub")).toBe(DID);

		const pending = auth.agent();

		fake.restoreError = undefined;
		fake.stored = fakeSession(DID);
		window.dispatchEvent(new Event("online"));
		await vi.waitFor(() => expect(auth.status()).toBe("signedIn"));
		expect(auth.agent()).toBe(pending);
		expect(seen).not.toContain("signedOut");
	});

	it("rejects calls while offline without counting them against the session", async () => {
		const { auth } = setup(
			{ restoreError: new ColibriError({ code: "NetworkFailed" }) },
			{ storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();

		await expect(
			auth.agent()?.com.atproto.server.getSession(),
		).rejects.toBeDefined();

		expect(auth.health.dead()).toBe(false);
		expect(auth.status()).toBe("offline");
	});

	it("keeps the saved account when restoring fails unexpectedly", async () => {
		const storage = memoryStorage({ sub: DID });
		const { auth } = setup({ restoreError: new Error("boom") }, { storage });

		await auth.init();
		expect(auth.status()).toBe("offline");
		expect(storage.getItem("sub")).toBe(DID);
	});

	it("retries on a backoff until the saved sign-in loads", async () => {
		const { auth, fake } = setup(
			{ restoreError: new ColibriError({ code: "Unreachable" }) },
			{ storage: memoryStorage({ sub: DID }), reconnectBaseMs: 5 },
		);

		await auth.init();
		expect(auth.status()).toBe("offline");
		fake.restoreError = undefined;
		fake.stored = fakeSession(DID);
		await vi.waitFor(() => expect(auth.status()).toBe("signedIn"));
	});

	it("asks to sign in again when the session turns out to be revoked", async () => {
		const storage = memoryStorage({ sub: DID });

		const { auth, fake } = setup(
			{ restoreError: new ColibriError({ code: "Offline" }) },
			{ storage },
		);

		await auth.init();
		fake.restoreError = new ColibriError({ code: "InvalidToken" });
		window.dispatchEvent(new Event("online"));
		await vi.waitFor(() => expect(auth.status()).toBe("signedOut"));
		expect(auth.agent()).toBeUndefined();
		expect(storage.getItem("sub")).toBeNull();
	});
});

describe("session deletion", () => {
	it("keeps the session alive when a token refresh failed on the network", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };
		const { loadClient, captured } = capturingLoad(fake);

		const { auth } = setup(
			{},
			{ loadClient, storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();

		const cause = new Error("token refresh failed", {
			cause: new TypeError("Failed to fetch"),
		});

		cause.name = "TokenRefreshError";
		captured.onSessionDeleted?.(DID, cause);
		expect(auth.status()).toBe("signedIn");
	});

	it("expires when the provider refused the refresh", async () => {
		const fake: FakeClientState = { calls: [], stored: fakeSession(DID) };
		const { loadClient, captured } = capturingLoad(fake);

		const { auth } = setup(
			{},
			{ loadClient, storage: memoryStorage({ sub: DID }) },
		);

		await auth.init();

		const cause = new Error("The session was revoked");

		cause.name = "TokenRefreshError";
		captured.onSessionDeleted?.(DID, cause);
		expect(auth.status()).toBe("expired");
	});
});
