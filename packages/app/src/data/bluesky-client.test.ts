import { describe, expect, it } from "vitest";
import {
	blueskyClientOf,
	blueskyUrlRewriter,
	buildBskyProfileUrl,
	DEFAULT_BLUESKY_CLIENT,
	isKnownBlueskyClientID,
	normalizeBskyClientBase,
	resolveBlueskyClient,
	rewriteBskyUrl,
} from "./bluesky-client";
import type { PreferenceStore } from "./preferences/store";

describe("resolveBlueskyClient", () => {
	it("resolves a registry client", () => {
		expect(
			resolveBlueskyClient({
				preferredBlueskyClient: "mu",
				customBlueskyClientBase: "",
			}),
		).toMatchObject({ base: "mu.social", name: "Mu Social" });
	});

	it("falls back to Bluesky for a custom client without a host", () => {
		expect(
			resolveBlueskyClient({
				preferredBlueskyClient: "custom",
				customBlueskyClientBase: "localhost",
			}),
		).toBe(DEFAULT_BLUESKY_CLIENT);
	});

	it("falls back to Bluesky for a client that is not in the registry", () => {
		expect(isKnownBlueskyClientID("deer")).toBe(false);

		expect(
			blueskyClientOf({
				client: () => ({
					blueskyClient: "deer",
					customBlueskyClientBase: "",
				}),
			} as unknown as Pick<PreferenceStore, "client">),
		).toBe(DEFAULT_BLUESKY_CLIENT);
	});

	it("builds a profile URL", () => {
		expect(buildBskyProfileUrl(DEFAULT_BLUESKY_CLIENT, "did:plc:abc")).toBe(
			"https://bsky.app/profile/did:plc:abc",
		);
	});

	it("rejects input without a usable host", () => {
		expect(normalizeBskyClientBase("not a host")).toBeNull();
	});
});

describe("rewriteBskyUrl", () => {
	const parfait = resolveBlueskyClient({
		preferredBlueskyClient: "parfait",
		customBlueskyClientBase: "",
	});

	it("resolves Parfait", () => {
		expect(parfait).toMatchObject({ base: "parfait.social", name: "Parfait" });
	});

	it("moves a Bluesky link to the preferred client", () => {
		expect(
			rewriteBskyUrl("https://bsky.app/profile/lou.gg/post/3abc?x=1", parfait),
		).toBe("https://parfait.social/profile/lou.gg/post/3abc?x=1");

		expect(rewriteBskyUrl("https://witchsky.app/profile/lou.gg", parfait)).toBe(
			"https://parfait.social/profile/lou.gg",
		);

		for (const path of [
			"/profile/lou.gg/",
			"/profile/lou.gg/lists/abc",
			"/profile/lou.gg/post/3abc/liked-by",
		]) {
			expect(rewriteBskyUrl(`https://bsky.app${path}`, parfait)).toBe(
				`https://parfait.social${path}`,
			);
		}
	});

	it("leaves other links alone", () => {
		for (const uri of [
			"https://example.com/profile/lou.gg",
			"https://deer.social/profile/lou.gg",
			"https://parfait.social/profile/lou.gg",
			"not a url",
			"mailto:hi@bsky.app",
			"https://bsky.app",
			"https://bsky.app/",
			"https://bsky.app/settings",
			"https://bsky.app/search?q=%23birds",
			"https://bsky.app/profile",
		]) {
			expect(rewriteBskyUrl(uri, parfait)).toBe(uri);
		}
	});

	it("reads the preferred client from preferences", () => {
		const preferences = {
			client: () => ({
				blueskyClient: "custom",
				customBlueskyClientBase: "sky.example.com",
			}),
		} as unknown as Pick<PreferenceStore, "client">;

		expect(
			blueskyUrlRewriter(preferences)("https://bsky.app/profile/lou.gg"),
		).toBe("https://sky.example.com/profile/lou.gg");
	});

	it("leaves links as written when no app is picked", () => {
		const preferences = {
			client: () => ({
				blueskyClient: undefined,
				customBlueskyClientBase: "",
			}),
		} as unknown as Pick<PreferenceStore, "client">;

		expect(
			blueskyUrlRewriter(preferences)("https://parfait.social/profile/lou.gg"),
		).toBe("https://parfait.social/profile/lou.gg");
	});

	it("leaves links as written for another app without an address", () => {
		const preferences = {
			client: () => ({
				blueskyClient: "custom",
				customBlueskyClientBase: "",
			}),
		} as unknown as Pick<PreferenceStore, "client">;

		expect(
			blueskyUrlRewriter(preferences)("https://witchsky.app/profile/lou.gg"),
		).toBe("https://witchsky.app/profile/lou.gg");
	});

	it("rewrites to Bluesky once Bluesky is picked", () => {
		const preferences = {
			client: () => ({
				blueskyClient: "bluesky",
				customBlueskyClientBase: "",
			}),
		} as unknown as Pick<PreferenceStore, "client">;

		expect(
			blueskyUrlRewriter(preferences)("https://parfait.social/profile/lou.gg"),
		).toBe("https://bsky.app/profile/lou.gg");
	});
});
