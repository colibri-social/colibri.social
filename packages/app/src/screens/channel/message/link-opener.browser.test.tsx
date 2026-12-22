import { describe, expect, it } from "vitest";
import type { PreferenceStore } from "../../../data/preferences/store";
import { trustsHost } from "./link-opener";

const preferring = (blueskyClient: string, customBlueskyClientBase = "") => {
	return {
		client: () => ({ blueskyClient, customBlueskyClientBase }),
	} as unknown as Pick<PreferenceStore, "client">;
};

describe("link trust", () => {
	it("trusts the preferred Bluesky client", () => {
		expect(trustsHost("parfait.social", preferring("parfait"))).toBe(true);
		expect(trustsHost("Parfait.Social", preferring("parfait"))).toBe(true);

		expect(
			trustsHost("sky.example.com", preferring("custom", "sky.example.com")),
		).toBe(true);
	});

	it("keeps warning for other Bluesky clients", () => {
		expect(trustsHost("witchsky.app", preferring("parfait"))).toBe(false);
	});

	it("keeps the default trusted hosts", () => {
		expect(trustsHost("bsky.app", preferring("parfait"))).toBe(true);
	});
});
