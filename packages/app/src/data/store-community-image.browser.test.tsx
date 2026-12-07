import type { Did } from "@colibri-social/sdk";
import { afterEach, describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import { createDataStore, type DataStore } from "./store";

const HQ = "did:plc:colibrihqspace2a4b6c8d" as Did;
const BANNER = "https://cdn.test/banner-new.png";

const stores: DataStore[] = [];

afterEach(() => {
	for (const store of stores.splice(0)) store.dispose();

	setLatency(0);
});

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const setup = async () => {
	setLatency(0);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	stores.push(store);
	await until(() => !!store.communities.value());

	const hq = () => {
		return store.communities.value()?.find((entry) => entry.did === HQ);
	};

	const view = hq();

	if (!view) throw new Error("HQ missing");

	source.putCommunityImage = async (input) => {
		return { ...view, [input.kind]: BANNER };
	};

	source.deleteCommunityImage = async (input) => {
		return { ...view, [input.kind]: undefined };
	};

	return { store, hq };
};

describe("community.setImage", () => {
	it("shows the uploaded banner without waiting for a live event", async () => {
		const { store, hq } = await setup();
		const file = new File(["x"], "banner.png", { type: "image/png" });

		await store.community.setImage(HQ, "banner", file);
		expect(hq()?.banner).toBe(BANNER);
	});

	it("drops a removed banner without waiting for a live event", async () => {
		const { store, hq } = await setup();

		await store.community.setImage(HQ, "banner", null);
		expect(hq()?.banner).toBeUndefined();
	});
});
