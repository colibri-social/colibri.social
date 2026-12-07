import type { Did, ProfileView } from "@colibri-social/sdk";
import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataStore } from "../store";
import { createFetchedOwner, PACK_OWNER_TIMEOUT_MS } from "./pack-preview";

const OWNER = "did:plc:owner" as Did;

const profile = {
	did: OWNER,
	handle: "owner.test",
	displayName: "Owner",
} as unknown as ProfileView;

const storeWith = (getProfile: () => Promise<ProfileView>) => {
	const source = {
		getProfile: vi.fn(getProfile),
		getCommunity: vi.fn(() => new Promise(() => {})),
	};

	return { data: { source } as unknown as DataStore, source };
};

const watch = (data: DataStore) => {
	return createRoot((dispose) => {
		const owner = createFetchedOwner(data, () => OWNER);

		return { owner, dispose };
	});
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("pack owner loading", () => {
	it("falls back after the timeout and retries on the next open", async () => {
		const hanging = () => {
			return new Promise<ProfileView>(() => {});
		};

		const { data, source } = storeWith(hanging);
		const first = watch(data);

		await vi.advanceTimersByTimeAsync(PACK_OWNER_TIMEOUT_MS);

		expect(first.owner()?.handle).toBe("");
		expect(first.owner()?.did).toBe(OWNER);

		first.dispose();
		source.getProfile.mockImplementation(async () => profile);

		const second = watch(data);

		await vi.advanceTimersByTimeAsync(0);

		expect(source.getProfile).toHaveBeenCalledTimes(2);
		expect(second.owner()?.handle).toBe("owner.test");

		second.dispose();
	});
});
