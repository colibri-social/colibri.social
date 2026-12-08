import { ColibriError } from "@colibri-social/lib";
import type { Did } from "@colibri-social/sdk";
import type { EmojiCatalogView } from "@colibri-social/sdk/emoji";
import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CATALOG_REVISIT_GAP_MS, createEmojiStore } from "./emoji-store";
import type { DataSource } from "./source";

vi.mock(
	"@colibri-social/ui",
	() => import("../../../ui/src/utils/emoji-name-match"),
);

const OWNER = "did:plc:owner" as Did;
const VIEWER = "did:plc:viewer" as Did;

const catalogOf = (community: Did): EmojiCatalogView => {
	return {
		community,
		emojis: [],
		packs: [],
	};
};

const setup = (listEmoji: (did: Did) => Promise<EmojiCatalogView>) => {
	const source = {
		listEmoji: vi.fn(listEmoji),
		subscribe: () => () => {},
	} as unknown as DataSource;

	const store = createRoot(() => createEmojiStore(source, () => VIEWER));

	return { store, listEmoji: source.listEmoji as ReturnType<typeof vi.fn> };
};

const failing = (error: ColibriError) => {
	let calls = 0;

	return async (did: Did) => {
		calls += 1;

		if (calls === 1) throw error;

		return catalogOf(did);
	};
};

const settle = async () => {
	await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date("2026-12-01T10:00:00.000Z"));
});

afterEach(() => {
	vi.useRealTimers();
});

describe("failed catalog revisit", () => {
	it("refetches a failed catalog on the next read after the gap", async () => {
		const { store, listEmoji } = setup(
			failing(new ColibriError({ code: "UpstreamFailure" })),
		);

		store.catalog(OWNER);
		await settle();
		expect(store.catalog(OWNER).error()).toBeDefined();

		await settle();
		expect(listEmoji).toHaveBeenCalledTimes(1);

		vi.setSystemTime(Date.now() + CATALOG_REVISIT_GAP_MS);

		const load = store.catalog(OWNER);

		await settle();

		expect(listEmoji).toHaveBeenCalledTimes(2);
		expect(load.error()).toBeUndefined();
		expect(load.value()).toEqual(catalogOf(OWNER));
	});

	it("waits out a longer Retry-After before refetching", async () => {
		const { store, listEmoji } = setup(
			failing(
				new ColibriError({
					code: "RateLimited",
					retryAfterMs: 30_000,
				}),
			),
		);

		store.catalog(OWNER);
		await settle();

		vi.setSystemTime(Date.now() + CATALOG_REVISIT_GAP_MS);
		store.catalog(OWNER);
		await settle();
		expect(listEmoji).toHaveBeenCalledTimes(1);

		vi.setSystemTime(Date.now() + 30_000);
		store.catalog(OWNER);
		await settle();
		expect(listEmoji).toHaveBeenCalledTimes(2);
	});

	it("leaves a failure that retrying cannot fix to the backoff", async () => {
		const { store, listEmoji } = setup(
			failing(new ColibriError({ code: "Forbidden" })),
		);

		store.catalog(OWNER);
		await settle();

		vi.setSystemTime(Date.now() + CATALOG_REVISIT_GAP_MS);
		store.catalog(OWNER);
		await settle();

		expect(listEmoji).toHaveBeenCalledTimes(1);
	});
});

describe("catalog revalidation", () => {
	it("refetches a catalog loaded before the pack was opened", async () => {
		const { store, listEmoji } = setup(async (did) => catalogOf(did));

		store.catalog(OWNER);
		await settle();

		vi.setSystemTime(Date.now() + 1);

		expect(store.revalidateCatalog(OWNER, Date.now())).toBe(true);
		await settle();
		expect(listEmoji).toHaveBeenCalledTimes(2);
	});

	it("keeps a catalog loaded after the pack was opened", async () => {
		const { store, listEmoji } = setup(async (did) => catalogOf(did));
		const openedAt = Date.now();

		store.catalog(OWNER);
		await settle();

		expect(store.revalidateCatalog(OWNER, openedAt)).toBe(false);
		expect(listEmoji).toHaveBeenCalledTimes(1);
	});
});
