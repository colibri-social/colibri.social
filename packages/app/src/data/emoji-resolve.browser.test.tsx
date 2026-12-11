import { ColibriError } from "@colibri-social/lib";
import type {
	CommunityView,
	Datetime,
	Did,
	LiveEvent,
} from "@colibri-social/sdk";
import type {
	EmojiCatalogView,
	EmojiFollowView,
	EmojiLibraryView,
	EmojiView,
} from "@colibri-social/sdk/emoji";
import { createEffect, createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import {
	CUSTOM_EMOJI_FEATURE,
	EMOJI_BATCH_LIMIT,
	type EmojiBatchView,
} from "./emoji";
import {
	createEmojiStore,
	EMOJI_MISS_RETRIES,
	EMOJI_RETRY_DELAYS_MS,
	type EmojiSeed,
} from "./emoji-store";
import type { DataSource } from "./source";

const SPACE = "did:plc:space" as Did;
const ARTIST = "did:plc:artist" as Did;
const OTHER = "did:plc:other" as Did;
const VIEWER = "did:plc:viewer" as Did;
const CREATED = "2026-10-12T10:00:00.000Z" as Datetime;

const emoji = (owner: Did, name: string): EmojiView => {
	const id = `at://${owner}/blue.moji.collection.item/${name}`;

	return {
		id,
		ref: { provider: "blue.moji", uri: id, owner },
		name,
		images: [{ src: `${name}.png`, format: "png", animated: false }],
		image: `${name}.png`,
		createdAt: CREATED,
	};
};

const catalogOf = (community: Did, emojis: EmojiView[]): EmojiCatalogView => {
	return {
		community,
		emojis,
		packs: [],
	};
};

const packFollow = (rkey: string, emojis: EmojiView[]): EmojiFollowView => {
	const subject = `at://${ARTIST}/blue.moji.packs.pack/${rkey}`;

	return {
		uri: `at://${VIEWER}/social.colibri.beta.emoji.follow/${rkey}`,
		rkey,
		subject,
		kind: "pack",
		state: "available",
		owner: { did: ARTIST, kind: "user", displayName: "Ari" },
		pack: {
			id: subject,
			provider: "blue.moji",
			name: rkey,
			emojis: emojis.map((entry) => entry.id),
			createdAt: CREATED,
		},
		emojis,
		createdAt: CREATED,
	};
};

const flush = () => {
	return new Promise((resolve) => setTimeout(resolve, 0));
};

const setup = (library: EmojiLibraryView, policy?: string) => {
	const listeners = new Set<(event: LiveEvent) => void>();

	const catalogs: Record<string, EmojiCatalogView> = {
		[SPACE]: catalogOf(SPACE, [emoji(SPACE, "shipit")]),
		[ARTIST]: catalogOf(ARTIST, [emoji(ARTIST, "badger")]),
		[VIEWER]: library.own,
	};

	const source = {
		listEmoji: vi.fn(async (did: Did) => catalogs[did] ?? catalogOf(did, [])),
		getEmojiLibrary: vi.fn(async () => library),
		subscribe: (listener: (event: LiveEvent) => void) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
	} as unknown as DataSource;

	const spaces = [
		{ did: SPACE, name: "Colibri HQ", customEmoji: policy },
	] as unknown as CommunityView[];

	const store = createRoot(() =>
		createEmojiStore(
			source,
			() => VIEWER,
			() => spaces,
		),
	);

	const emit = (event: LiveEvent) => {
		for (const listener of listeners) listener(event);
	};

	return { store, source, emit };
};

describe("emoji resolution", () => {
	it("resolves an emoji from an unfollowed pack once its owner catalog loads", async () => {
		const badger = emoji(ARTIST, "badger");

		const { store, source } = setup({
			own: catalogOf(VIEWER, []),
			follows: [],
		});

		const resolved = store.emojiByUri(badger.id);

		expect(store.resolve(SPACE, badger.id)).toBeUndefined();
		await flush();
		expect(source.listEmoji).toHaveBeenCalledWith(ARTIST);
		expect(resolved()?.name).toBe("badger");
		expect(store.resolve(SPACE, badger.id)).toBe(resolved());

		expect(
			store.mention(SPACE, { $type: CUSTOM_EMOJI_FEATURE, uri: badger.id })
				?.name,
		).toBe("badger");
	});

	it("checks the Space policy before loading the owner catalog", async () => {
		const badger = emoji(ARTIST, "badger");

		const { store, source } = setup(
			{ own: catalogOf(VIEWER, []), follows: [] },
			"local",
		);

		expect(store.resolve(SPACE, badger.id)).toBeUndefined();
		await flush();
		expect(store.resolve(SPACE, badger.id)).toBeUndefined();
		expect(source.listEmoji).not.toHaveBeenCalledWith(ARTIST);
	});

	it("keeps the resolved emoji when an unrelated pack is followed", async () => {
		const cat = emoji(ARTIST, "cat");
		const owl = emoji(ARTIST, "owl");

		const { store, emit } = setup({
			own: catalogOf(VIEWER, []),
			follows: [packFollow("cats", [cat])],
		});

		store.library();
		await flush();

		const before = store.resolve(SPACE, cat.id);

		expect(before?.name).toBe("cat");

		let runs = 0;

		const dispose = createRoot((done) => {
			const read = store.emojiByUri(cat.id);

			createEffect(() => {
				read();
				runs++;
			});

			return done;
		});

		await flush();

		emit({
			$type: "emojiLibraryEvent",
			library: {
				own: catalogOf(VIEWER, []),
				follows: [
					packFollow("cats", [emoji(ARTIST, "cat")]),
					packFollow("owls", [owl]),
				],
			},
		});

		await flush();
		expect(store.packFollowOf(owl.id)?.rkey).toBe("owls");
		expect(store.resolve(SPACE, cat.id)).toBe(before);
		expect(runs).toBe(1);
		dispose();
	});
});

describe("emoji lookup by name", () => {
	it("finds an emoji once its catalog loads after the first lookup", async () => {
		const { store } = setup({
			own: catalogOf(VIEWER, []),
			follows: [],
		});

		expect(store.find(SPACE, "shipit")).toBeUndefined();
		await flush();
		expect(store.find(SPACE, "shipit")?.id).toBe(emoji(SPACE, "shipit").id);

		expect(store.reactionShortcode(SPACE, emoji(SPACE, "shipit").id)).toBe(
			":shipit:",
		);
	});
});

describe("emoji first sight", () => {
	const badger = emoji(ARTIST, "badger");
	const otter = emoji(OTHER, "otter");
	const gone = emoji(ARTIST, "gone");

	const setupBatch = (
		getEmojis: (uris: readonly string[]) => Promise<EmojiBatchView>,
		seed?: EmojiSeed,
	) => {
		const offers: EmojiSeed[] = [];
		const batchSpy = vi.fn(getEmojis);

		const source = {
			listEmoji: vi.fn(async (did: Did) =>
				catalogOf(did, did === ARTIST ? [badger] : []),
			),
			getEmojis: batchSpy,
			getEmojiLibrary: vi.fn(async () => ({
				own: catalogOf(VIEWER, []),
				follows: [],
			})),
			subscribe: () => () => {},
		} as unknown as DataSource;

		const store = createRoot(() =>
			createEmojiStore(
				source,
				() => VIEWER,
				() => [{ did: SPACE, name: "Colibri HQ" } as unknown as CommunityView],
				{ seed, offer: (next) => offers.push(next) },
			),
		);

		return { store, source, offers, batchSpy };
	};

	it("resolves emoji from several owners in one request", async () => {
		const { store, source, offers } = setupBatch(async (uris) => ({
			emojis: [badger, otter].filter((entry) => uris.includes(entry.id)),
			unreachable: [],
		}));

		const first = store.emojiByUri(badger.id);
		const second = store.emojiByUri(otter.id);
		const third = store.emojiByUri(gone.id);

		expect(store.availability(SPACE, badger.id)).toBe("loading");
		await flush();
		expect(source.getEmojis).toHaveBeenCalledTimes(1);

		expect(source.getEmojis).toHaveBeenCalledWith([
			badger.id,
			otter.id,
			gone.id,
		]);

		expect(source.listEmoji).not.toHaveBeenCalledWith(ARTIST);
		expect(first()?.name).toBe("badger");
		expect(second()?.name).toBe("otter");
		expect(third()).toBeUndefined();
		expect(store.availability(SPACE, gone.id)).toBe("unavailable");

		expect(Object.keys(offers.at(-1)?.emojis ?? {})).toEqual([
			badger.id,
			otter.id,
		]);
	});

	it("splits large batches", async () => {
		const { store, batchSpy } = setupBatch(async () => ({
			emojis: [],
			unreachable: [],
		}));

		for (let index = 0; index < EMOJI_BATCH_LIMIT + 1; index++) {
			store.emojiByUri(emoji(ARTIST, `e${index}`).id);
		}

		await flush();

		expect(batchSpy.mock.calls.map(([uris]) => uris.length)).toEqual([
			EMOJI_BATCH_LIMIT,
			1,
		]);
	});

	it("falls back to the owner catalog when the AppView lacks the method", async () => {
		const { store, source } = setupBatch(async () => {
			throw new ColibriError({ code: "InternalError", status: 501 });
		});

		const resolved = store.emojiByUri(badger.id);

		await flush();
		await flush();
		expect(source.listEmoji).toHaveBeenCalledWith(ARTIST);
		expect(resolved()?.name).toBe("badger");
		store.emojiByUri(otter.id);
		await flush();
		expect(source.getEmojis).toHaveBeenCalledTimes(1);
	});

	it("retries a failed batch with backoff and recovers", async () => {
		vi.useFakeTimers();

		try {
			let fail = true;

			const { store, source } = setupBatch(async (uris) => {
				if (fail) throw new TypeError("Failed to fetch");

				return {
					emojis: [badger].filter((entry) => uris.includes(entry.id)),
					unreachable: [],
				};
			});

			const resolved = store.emojiByUri(badger.id);

			await vi.advanceTimersByTimeAsync(0);
			expect(resolved()).toBeUndefined();
			expect(store.availability(SPACE, badger.id)).toBe("loading");
			fail = false;
			await vi.advanceTimersByTimeAsync(EMOJI_RETRY_DELAYS_MS[0] ?? 0);
			expect(source.getEmojis).toHaveBeenCalledTimes(2);
			expect(resolved()?.name).toBe("badger");
			expect(source.listEmoji).not.toHaveBeenCalledWith(ARTIST);
		} finally {
			vi.useRealTimers();
		}
	});

	it("asks again for owners the AppView could not reach", async () => {
		vi.useFakeTimers();

		try {
			let reachable = false;

			const { store } = setupBatch(async () =>
				reachable
					? { emojis: [badger], unreachable: [] }
					: { emojis: [], unreachable: [ARTIST] },
			);

			const resolved = store.emojiByUri(badger.id);

			await vi.advanceTimersByTimeAsync(0);
			expect(resolved()).toBeUndefined();
			reachable = true;
			await vi.advanceTimersByTimeAsync(EMOJI_RETRY_DELAYS_MS[0] ?? 0);
			expect(resolved()?.name).toBe("badger");
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows cached emoji at once and keeps them through a miss", async () => {
		const { store, source } = setupBatch(
			async () => ({ emojis: [], unreachable: [] }),
			{ emojis: { [badger.id]: badger } },
		);

		const resolved = store.emojiByUri(badger.id);

		expect(resolved()?.name).toBe("badger");
		await flush();
		expect(source.getEmojis).toHaveBeenCalledWith([badger.id]);
		expect(resolved()?.name).toBe("badger");
	});

	it("asks again for an emoji the AppView hasn't indexed yet", async () => {
		vi.useFakeTimers();

		try {
			let indexed = false;

			const { store } = setupBatch(async () => ({
				emojis: indexed ? [badger] : [],
				unreachable: [],
			}));

			const resolved = store.emojiByUri(badger.id);

			await vi.advanceTimersByTimeAsync(0);
			expect(resolved()).toBeUndefined();
			expect(store.availability(SPACE, badger.id)).toBe("unavailable");
			indexed = true;
			await vi.advanceTimersByTimeAsync(EMOJI_RETRY_DELAYS_MS[0] ?? 0);
			expect(resolved()?.name).toBe("badger");
		} finally {
			vi.useRealTimers();
		}
	});

	it("stops asking about a missing emoji after a few tries", async () => {
		vi.useFakeTimers();

		try {
			const { store, batchSpy } = setupBatch(async () => ({
				emojis: [],
				unreachable: [],
			}));

			store.emojiByUri(gone.id);
			await vi.advanceTimersByTimeAsync(0);

			for (const delay of EMOJI_RETRY_DELAYS_MS) {
				await vi.advanceTimersByTimeAsync(delay);
			}

			expect(batchSpy).toHaveBeenCalledTimes(EMOJI_MISS_RETRIES + 1);
		} finally {
			vi.useRealTimers();
		}
	});

	it("drops a cached emoji whose image broke and that the AppView no longer has", async () => {
		const { store } = setupBatch(
			async () => ({ emojis: [], unreachable: [] }),
			{
				emojis: { [badger.id]: badger },
			},
		);

		const resolved = store.emojiByUri(badger.id);

		await flush();

		await expect(store.refreshImage(badger.id, badger.image)).resolves.toBe(
			false,
		);

		expect(resolved()).toBeUndefined();
	});

	it("refreshes a failed image through the batch", async () => {
		const fresh = { ...badger, image: "badger-fresh.png" };
		let current = badger;

		const { store, source } = setupBatch(async () => ({
			emojis: [current],
			unreachable: [],
		}));

		const resolved = store.emojiByUri(badger.id);

		await flush();
		current = fresh;

		await expect(store.refreshImage(badger.id, badger.image)).resolves.toBe(
			true,
		);

		expect(source.getEmojis).toHaveBeenCalledTimes(2);
		expect(resolved()?.image).toBe("badger-fresh.png");
		expect(source.listEmoji).not.toHaveBeenCalledWith(ARTIST);
	});

	it("asks again for emoji whose signed links expire before a cutoff", async () => {
		const signed = (name: string, exp: number) => {
			return `https://api.test/xrpc/social.colibri.beta.blob.get?cid=${name}&exp=${exp}&sig=s`;
		};

		const expiring = { ...badger, image: signed("badger", 1_000) };
		const lasting = { ...otter, image: signed("otter", 9_000) };
		const fresh = { ...expiring, image: signed("badger", 5_000) };
		let current = [expiring, lasting];

		const { store, source } = setupBatch(async (uris) => ({
			emojis: current.filter((entry) => uris.includes(entry.id)),
			unreachable: [],
		}));

		const resolved = store.emojiByUri(badger.id);

		store.emojiByUri(otter.id);
		await flush();
		current = [fresh, lasting];

		store.refreshMedia(2_000_000);
		await flush();
		expect(source.getEmojis).toHaveBeenCalledTimes(2);
		expect(source.getEmojis).toHaveBeenLastCalledWith([badger.id]);
		expect(resolved()?.image).toBe(fresh.image);
	});
});

describe("emoji from other apps", () => {
	const fresh = emoji(VIEWER, "fresh");
	const badger = emoji(ARTIST, "badger");

	const setupBatch = (
		getEmojis: (uris: readonly string[]) => Promise<EmojiBatchView>,
		catalogs: Record<string, EmojiCatalogView> = {},
	) => {
		const listeners = new Set<(event: LiveEvent) => void>();

		let library: EmojiLibraryView = {
			own: catalogOf(VIEWER, []),
			follows: [],
		};

		const source = {
			listEmoji: vi.fn(async (did: Did) => catalogs[did] ?? catalogOf(did, [])),
			getEmojis: vi.fn(getEmojis),
			getEmojiLibrary: vi.fn(async () => library),
			subscribe: (listener: (event: LiveEvent) => void) => {
				listeners.add(listener);

				return () => listeners.delete(listener);
			},
		} as unknown as DataSource;

		const store = createRoot(() =>
			createEmojiStore(
				source,
				() => VIEWER,
				() => [{ did: SPACE, name: "Colibri HQ" } as unknown as CommunityView],
			),
		);

		const setLibrary = (next: EmojiLibraryView) => {
			library = next;
		};

		return { store, source, setLibrary };
	};

	it("asks the AppView when the owner's catalog lacks the emoji", async () => {
		const { store, source } = setupBatch(async (uris) => ({
			emojis: [fresh].filter((entry) => uris.includes(entry.id)),
			unreachable: [],
		}));

		store.catalog(VIEWER);
		await flush();

		const resolved = store.emojiByUri(fresh.id);

		expect(store.availability(SPACE, fresh.id)).toBe("loading");
		await flush();
		expect(source.getEmojis).toHaveBeenCalledWith([fresh.id]);
		expect(resolved()?.name).toBe("fresh");
	});

	it("resolves once an owner catalog created later loads the emoji", async () => {
		const { store } = setupBatch(
			async () => ({ emojis: [], unreachable: [] }),
			{
				[ARTIST]: catalogOf(ARTIST, [badger]),
			},
		);

		const resolved = store.emojiByUri(badger.id);

		await flush();
		expect(resolved()).toBeUndefined();
		store.catalog(ARTIST);
		await flush();
		expect(resolved()?.name).toBe("badger");
	});

	it("asks again for a missing emoji after a resume", async () => {
		vi.useFakeTimers();

		try {
			let indexed = false;

			const { store, source } = setupBatch(async () => ({
				emojis: indexed ? [badger] : [],
				unreachable: [],
			}));

			const resolved = store.emojiByUri(badger.id);

			await vi.advanceTimersByTimeAsync(0);

			for (const delay of EMOJI_RETRY_DELAYS_MS) {
				await vi.advanceTimersByTimeAsync(delay);
			}

			expect(source.getEmojis).toHaveBeenCalledTimes(EMOJI_MISS_RETRIES + 1);
			indexed = true;
			store.resume();
			await vi.advanceTimersByTimeAsync(0);
			expect(source.getEmojis).toHaveBeenCalledTimes(EMOJI_MISS_RETRIES + 2);
			expect(resolved()?.name).toBe("badger");
		} finally {
			vi.useRealTimers();
		}
	});

	it("refreshes loaded catalogs on resume", async () => {
		const catalogs: Record<string, EmojiCatalogView> = {
			[SPACE]: catalogOf(SPACE, []),
		};

		const { store, source } = setupBatch(
			async () => ({ emojis: [], unreachable: [] }),
			catalogs,
		);

		store.catalog(SPACE);
		await flush();
		catalogs[SPACE] = catalogOf(SPACE, [emoji(SPACE, "party")]);
		store.resume();
		await flush();
		expect(source.listEmoji).toHaveBeenCalledTimes(2);

		expect(
			store
				.catalog(SPACE)
				.value()
				?.emojis.map((e) => e.name),
		).toEqual(["party"]);
	});

	it("keeps your catalog in step with a library refresh", async () => {
		const { store, setLibrary } = setupBatch(async () => ({
			emojis: [],
			unreachable: [],
		}));

		store.catalog(VIEWER);
		store.library();
		await flush();
		setLibrary({ own: catalogOf(VIEWER, [fresh]), follows: [] });
		await store.library().refresh();
		expect(store.catalog(VIEWER).value()?.emojis).toEqual([fresh]);
	});
});

describe("picker emoji", () => {
	it("resolves a usage uri the Space policy allows and hides the rest", async () => {
		const shipit = emoji(SPACE, "shipit");

		const { store } = setup(
			{ own: catalogOf(VIEWER, []), follows: [] },
			"none",
		);

		const picked = () => {
			return store.pickerEmoji(undefined, shipit.id);
		};

		expect(store.pickerEmoji(SPACE, shipit.id)).toBeUndefined();
		store.catalog(SPACE);
		await flush();

		expect(picked()).toEqual({
			id: shipit.id,
			name: "shipit",
			src: "shipit.png",
		});

		expect(store.pickerEmoji(SPACE, shipit.id)).toBeUndefined();
	});
});
