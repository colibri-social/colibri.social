import {
	type ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import type {
	CommunityView,
	CustomEmojiPolicy,
	Did,
	Facet,
} from "@colibri-social/sdk";
import {
	type EmojiCatalogView,
	type EmojiFollowView,
	type EmojiLibraryView,
	type EmojiOwner,
	type EmojiPackView,
	type EmojiView,
	orderByKeys,
	repoOfUri,
} from "@colibri-social/sdk/emoji";
import {
	type CustomEmoji,
	type CustomEmojiSuggestion,
	type EmojiPack,
	emojiNameRank,
	type RichTextCustomEmoji,
} from "@colibri-social/ui";
import {
	type Accessor,
	batch,
	createMemo,
	createRoot,
	createSignal,
	getOwner,
	onCleanup,
	type Setter,
	untrack,
} from "solid-js";
import {
	allowsEmojiUri,
	attachEmojiFacets,
	EMOJI_BATCH_LIMIT,
	emojiPolicy,
	emojiRegistry,
	filterEmojiFacets,
	followOf,
	packEmoji,
	packFollowOf,
	readEmojiFeature,
	sortedEmoji,
	type UpdateEmojiPackInput,
	ungroupedEmoji,
} from "./emoji";
import { expiresAt } from "./media-link";
import type { DataSource } from "./source";

const log = createLogger("emoji-store");

export type EmojiLoad<T> = {
	value: Accessor<T | undefined>;
	loading: Accessor<boolean>;
	error: Accessor<unknown>;
	failures: Accessor<number>;
	refresh: () => Promise<void>;
	set: (next: T) => void;
};

export type EmojiCatalog = EmojiLoad<EmojiCatalogView>;

export type EmojiAvailability = "loading" | "unavailable";

type EmojiLibrary = EmojiLoad<EmojiLibraryView>;

type EmojiRow = {
	emoji: EmojiView;
	label: string;
	entry: string;
};

type EmojiIndex = {
	rows: EmojiRow[];
	byId: Map<string, EmojiView>;
	byName: Map<string, EmojiView>;
};

type LoadHooks = {
	onChange?: () => void;
	onSettle?: (failed: boolean, refresh: () => Promise<void>) => void;
};

const createLoad = <T>(
	fetch: () => Promise<T>,
	seed?: T,
	hooks: LoadHooks = {},
): EmojiLoad<T> => {
	return createRoot(() => {
		const [value, setValue] = createSignal<T | undefined>(seed);
		const [loading, setLoading] = createSignal(true);
		const [error, setError] = createSignal<unknown>();
		const [failures, setFailures] = createSignal(0);
		let generation = 0;

		const refresh = async () => {
			const current = ++generation;

			setLoading(true);

			try {
				const next = await fetch();

				if (current !== generation) return;

				batch(() => {
					setValue(() => next);
					setError(undefined);
					setFailures(0);
				});

				hooks.onChange?.();
				hooks.onSettle?.(false, refresh);
			} catch (failure) {
				if (current !== generation) return;

				batch(() => {
					setError(() => failure);
					setFailures((count) => count + 1);
				});

				hooks.onSettle?.(true, refresh);
			} finally {
				if (current === generation) setLoading(false);
			}
		};

		void refresh();

		return {
			value,
			loading,
			error,
			failures,
			refresh,
			set: (next) => {
				generation++;

				batch(() => {
					setValue(() => next);
					setError(undefined);
					setFailures(0);
					setLoading(false);
				});

				hooks.onChange?.();
				hooks.onSettle?.(false, refresh);
			},
		};
	});
};

export const EMOJI_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

export const EMOJI_WAKE_SPACING_MS = 5_000;

export const EMOJI_MISS_RETRIES = 3;

export const CATALOG_REVISIT_GAP_MS = 1_500;

type RetryEntry = {
	attempt: number;
	timer?: ReturnType<typeof setTimeout>;
	run: () => void;
};

const createRetries = (now: () => number = Date.now) => {
	const entries = new Map<string, RetryEntry>();
	let lastWake = Number.NEGATIVE_INFINITY;

	const fire = (entry: RetryEntry) => {
		clearTimeout(entry.timer);
		entry.timer = undefined;
		entry.run();
	};

	return {
		schedule: (key: string, run: () => void) => {
			const entry = entries.get(key) ?? { attempt: 0, run };

			entry.run = run;
			clearTimeout(entry.timer);

			const delay = EMOJI_RETRY_DELAYS_MS[entry.attempt];

			entry.attempt += 1;

			entry.timer =
				delay === undefined ? undefined : setTimeout(() => fire(entry), delay);

			entries.set(key, entry);
		},
		settle: (key: string) => {
			const entry = entries.get(key);

			if (!entry) return;

			clearTimeout(entry.timer);
			entries.delete(key);
		},
		wake: () => {
			const at = now();

			if (at - lastWake < EMOJI_WAKE_SPACING_MS) return;

			lastWake = at;

			for (const entry of [...entries.values()]) fire(entry);
		},
		dispose: () => {
			for (const entry of entries.values()) clearTimeout(entry.timer);

			entries.clear();
		},
	};
};

const GET_EMOJIS_METHOD = "emoji.getEmojis";

const batchRejected = (error: ColibriError) => {
	return (
		error.status === 501 ||
		error.status === 404 ||
		error.context.unknownCode === "MethodNotImplemented" ||
		error.code === "ScopesMissing" ||
		error.code === "Forbidden"
	);
};

type Sighting =
	| { kind: "pending" }
	| { kind: "found"; emoji: EmojiView }
	| { kind: "missing" }
	| { kind: "failed"; failures: number }
	| { kind: "catalog" };

const EMOJI_SEED_LIMIT = 500;

export type EmojiSeed = {
	library?: EmojiLibraryView;
	catalogs?: Readonly<Record<string, EmojiCatalogView>>;
	emojis?: Readonly<Record<string, EmojiView>>;
};

export const pickerPacks = (
	catalog: EmojiCatalogView | undefined,
	ungroupedName: string,
): EmojiPack[] => {
	if (!catalog) return [];

	const toCustom = (emoji: EmojiView) => {
		return {
			id: emoji.id,
			name: emoji.name,
			src: emoji.image,
		};
	};

	const packs: EmojiPack[] = catalog.packs
		.map((pack) => ({
			id: pack.id,
			name: pack.name,
			emojis: packEmoji(catalog, pack).map(toCustom),
		}))
		.filter((pack) => pack.emojis.length > 0);

	const loose = ungroupedEmoji(catalog);

	if (loose.length > 0) {
		packs.unshift({
			id: `ungrouped:${catalog.community}`,
			name: ungroupedName,
			emojis: loose.map(toCustom),
		});
	}

	return packs;
};

export const OWN_EMOJI_LABEL = "Your emoji";

export const emojiOwnerName = (owner: EmojiOwner) => {
	return owner.displayName || owner.handle || "Someone on Colibri";
};

const emojiAuthorName = (owner: EmojiOwner) => {
	return (
		owner.displayName ||
		(owner.handle ? `@${owner.handle}` : emojiOwnerName(owner))
	);
};

type FollowOrigin = {
	listed: (owner: Did) => boolean;
	packOf: (emoji: EmojiView) => EmojiPackView | undefined;
	ownerLabel: (owner: EmojiOwner) => string;
};

const followedScope = (
	follows: readonly EmojiFollowView[],
	origin: FollowOrigin,
): EmojiScopeEntry[] => {
	const available = follows.filter((follow) => follow.state === "available");

	const packs = available
		.filter((follow) => follow.kind === "pack" && follow.pack)
		.map(
			(follow): EmojiScopeEntry => ({
				id: `follow:${follow.subject}`,
				label: follow.pack?.name ?? "",
				author: emojiAuthorName(follow.owner),
				catalog: {
					community: follow.owner.did,
					emojis: sortedEmoji(follow.emojis),
					packs: [],
				},
				grouped: false,
			}),
		);

	const sections = new Map<string, EmojiScopeEntry>();

	for (const follow of available) {
		if (follow.kind !== "emoji" || origin.listed(follow.owner.did)) continue;

		for (const emoji of follow.emojis) {
			const pack = origin.packOf(emoji);
			const id = pack ? `origin:${pack.id}` : `origin:${follow.owner.did}`;
			const existing = sections.get(id);

			if (existing?.catalog) {
				existing.catalog.emojis.push(emoji);

				continue;
			}

			sections.set(id, {
				id,
				label: pack ? pack.name : origin.ownerLabel(follow.owner),
				author: pack ? emojiAuthorName(follow.owner) : undefined,
				catalog: { community: follow.owner.did, emojis: [emoji], packs: [] },
				grouped: false,
			});
		}
	}

	const origins = [...sections.values()].map((entry) => ({
		...entry,
		catalog: entry.catalog && {
			...entry.catalog,
			emojis: sortedEmoji(entry.catalog.emojis),
		},
	}));

	return [...packs, ...origins];
};

const sameEmoji = (a: EmojiView | undefined, b: EmojiView | undefined) => {
	return (
		a === b ||
		(!!a &&
			!!b &&
			a.id === b.id &&
			a.name === b.name &&
			a.image === b.image &&
			a.alt === b.alt &&
			a.fallback === b.fallback &&
			a.ref.cid === b.ref.cid)
	);
};

const emojiIn = (emojis: readonly EmojiView[] | undefined, uri: string) => {
	return emojis?.find((emoji) => emoji.id === uri);
};

export type EmojiScopeEntry = {
	id: string;
	label: string;
	author?: string;
	catalog: EmojiCatalogView | undefined;
	grouped: boolean;
};

export const createEmojiStore = (
	source: DataSource,
	viewer: () => Did,
	communities: () => readonly CommunityView[] = () => [],
	cache: { seed?: EmojiSeed; offer?: (emoji: EmojiSeed) => void } = {},
	packOrder: () => readonly string[] = () => [],
) => {
	const catalogs = new Map<Did, EmojiCatalog>();

	const [catalogsAdded, markCatalogAdded] = createSignal(undefined, {
		equals: false,
	});

	let libraryLoad: EmojiLibrary | undefined;
	const sightings = new Map<string, [Accessor<Sighting>, Setter<Sighting>]>();
	const retries = createRetries();

	if (typeof window !== "undefined") {
		window.addEventListener("online", retries.wake);
		window.addEventListener("focus", retries.wake);

		if (getOwner()) {
			onCleanup(() => {
				window.removeEventListener("online", retries.wake);
				window.removeEventListener("focus", retries.wake);
				retries.dispose();
			});
		}
	}

	const foundEmoji = () => {
		const found: Record<string, EmojiView> = {};

		for (const [uri, [read]] of sightings) {
			const seen = untrack(read);

			if (seen.kind === "found") found[uri] = seen.emoji;
		}

		return Object.fromEntries(Object.entries(found).slice(-EMOJI_SEED_LIMIT));
	};

	const loaded = (): EmojiSeed => {
		const views: Record<string, EmojiCatalogView> = {};

		for (const [community, load] of catalogs) {
			const view = untrack(load.value);

			if (view) views[community] = view;
		}

		return {
			library: libraryLoad && untrack(libraryLoad.value),
			catalogs: views,
			emojis: foundEmoji(),
		};
	};

	const offer = () => {
		return cache.offer?.(loaded());
	};

	const retrying = (key: string, method: string) => {
		return (failed: boolean, refresh: () => Promise<void>) => {
			if (!failed) {
				retries.settle(key);

				return;
			}

			retries.schedule(key, () => {
				void refresh().then(() => {
					const load =
						key === "library" ? libraryLoad : catalogs.get(key as Did);

					const failure = load && untrack(load.error);

					if (failure) {
						log.warn("emoji retry failed", {
							code: classifyThrown(failure, { method }).code,
						});
					}
				});
			});
		};
	};

	const catalogFailedAt = new Map<Did, number>();
	const catalogLoadedAt = new Map<Did, number>();

	const catalogSettled = (community: Did) => {
		const retry = retrying(community, "emoji.getCatalog");

		return (failed: boolean, refresh: () => Promise<void>) => {
			if (failed) {
				catalogFailedAt.set(community, Date.now());
			} else {
				catalogLoadedAt.set(community, Date.now());
				catalogFailedAt.delete(community);
			}

			retry(failed, refresh);
		};
	};

	const revisitWait = (failure: ColibriError) => {
		return Math.max(CATALOG_REVISIT_GAP_MS, failure.retryAfterMs ?? 0);
	};

	const revisitFailedCatalog = (community: Did, load: EmojiCatalog) => {
		const failedAt = catalogFailedAt.get(community);
		const failure = untrack(load.error);

		if (failedAt === undefined || !failure || untrack(load.loading)) return;

		const classified = classifyThrown(failure, {
			method: "emoji.getCatalog",
		});

		if (!classified.retryable) return;
		if (Date.now() - failedAt < revisitWait(classified)) return;

		catalogFailedAt.delete(community);

		queueMicrotask(() => {
			if (!untrack(load.loading)) void load.refresh();
		});
	};

	const catalog = (community: Did) => {
		const existing = catalogs.get(community);

		if (existing) {
			revisitFailedCatalog(community, existing);

			return existing;
		}

		const created = createLoad(
			() => source.listEmoji(community),
			cache.seed?.catalogs?.[community],
			{ onChange: offer, onSettle: catalogSettled(community) },
		);

		catalogs.set(community, created);
		markCatalogAdded();

		return created;
	};

	const revalidateCatalog = (community: Did, since: number) => {
		const load = catalog(community);
		const loadedAt = catalogLoadedAt.get(community);

		if (untrack(load.loading) || untrack(load.error)) return false;
		if (loadedAt !== undefined && loadedAt >= since) return false;

		void load.refresh();

		return true;
	};

	const syncOwnCatalog = () => {
		const own = libraryLoad && untrack(libraryLoad.value)?.own;
		const entry = catalogs.get(viewer());

		if (own && entry && untrack(entry.value) !== own) entry.set(own);
	};

	const library = () => {
		libraryLoad ??= createLoad(
			() => source.getEmojiLibrary(),
			cache.seed?.library,
			{
				onChange: () => {
					syncOwnCatalog();
					offer();
				},
				onSettle: retrying("library", "emoji.getLibrary"),
			},
		);

		return libraryLoad;
	};

	let batchUnsupported = !source.getEmojis;
	let nextFlush: { uris: Set<string>; done: Promise<void> } | undefined;

	const setSighting = (uri: string, next: Sighting) => {
		return sightings.get(uri)?.[1](next);
	};

	const sightingOf = (uri: string) => {
		return sightings.get(uri)?.[0];
	};

	const retryKey = (uri: string) => {
		return `emoji ${uri}`;
	};

	const toCatalog = (uris: readonly string[]) => {
		return batch(() => {
			for (const uri of uris) {
				retries.settle(retryKey(uri));
				setSighting(uri, { kind: "catalog" });
			}
		});
	};

	const markFailed = (uri: string) => {
		const current = sightingOf(uri);
		const seen = current && untrack(current);

		if (seen?.kind === "found") return;

		setSighting(uri, {
			kind: "failed",
			failures: seen?.kind === "failed" ? seen.failures + 1 : 1,
		});

		retries.schedule(retryKey(uri), () => void enqueue(uri));
	};

	const misses = new Map<string, number>();
	const brokenImages = new Set<string>();

	const missKey = (uri: string) => {
		return `emoji miss ${uri}`;
	};

	const markMissing = (uri: string) => {
		retries.settle(retryKey(uri));

		const current = sightingOf(uri);

		if (
			current &&
			(untrack(current).kind !== "found" || brokenImages.has(uri))
		) {
			setSighting(uri, { kind: "missing" });
		}

		const count = (misses.get(uri) ?? 0) + 1;

		misses.set(uri, count);

		if (count > EMOJI_MISS_RETRIES) {
			retries.settle(missKey(uri));

			return;
		}

		retries.schedule(missKey(uri), () => void enqueue(uri));
	};

	const markFound = (uri: string, emoji: EmojiView) => {
		retries.settle(retryKey(uri));
		retries.settle(missKey(uri));
		misses.delete(uri);
		setSighting(uri, { kind: "found", emoji });
	};

	const requestBatch = async (uris: readonly string[]) => {
		const getEmojis = source.getEmojis;

		if (!getEmojis || batchUnsupported) {
			toCatalog(uris);

			return;
		}

		try {
			const result = await getEmojis(uris);
			const found = new Map(result.emojis.map((emoji) => [emoji.id, emoji]));
			const unreachable = new Set<string>(result.unreachable);

			batch(() => {
				for (const uri of uris) {
					const emoji = found.get(uri);

					if (emoji) markFound(uri, emoji);
					else if (unreachable.has(repoOfUri(uri) ?? "")) markFailed(uri);
					else markMissing(uri);
				}
			});

			if (found.size > 0) offer();
		} catch (thrown) {
			const failure = classifyThrown(thrown, { method: GET_EMOJIS_METHOD });

			log.warn("emoji batch failed", { code: failure.code });

			if (batchRejected(failure)) batchUnsupported = true;

			if (batchUnsupported || !failure.retryable) {
				toCatalog(uris);

				return;
			}

			batch(() => {
				for (const uri of uris) markFailed(uri);
			});
		}
	};

	const enqueue = (uri: string): Promise<void> => {
		if (!nextFlush) {
			const uris = new Set<string>();

			const done = new Promise<void>((resolve) =>
				queueMicrotask(() => {
					nextFlush = undefined;

					const list = [...uris];
					const work: Promise<void>[] = [];

					for (let at = 0; at < list.length; at += EMOJI_BATCH_LIMIT) {
						work.push(requestBatch(list.slice(at, at + EMOJI_BATCH_LIMIT)));
					}

					void Promise.all(work).then(() => resolve());
				}),
			);

			nextFlush = { uris, done };
		}

		nextFlush.uris.add(uri);

		return nextFlush.done;
	};

	const sighting = (uri: string): Accessor<Sighting> => {
		const existing = sightingOf(uri);

		if (existing) return existing;

		const seeded = cache.seed?.emojis?.[uri];

		const first: Sighting = batchUnsupported
			? { kind: "catalog" }
			: seeded
				? { kind: "found", emoji: seeded }
				: { kind: "pending" };

		const created = createSignal<Sighting>(first);

		sightings.set(uri, created);

		if (first.kind !== "catalog") void enqueue(uri);

		return created[0];
	};

	const patchLibrary = (
		change: (current: EmojiLibraryView) => EmojiLibraryView,
	) => {
		const current = libraryLoad?.value();

		if (libraryLoad && current) libraryLoad.set(change(current));
	};

	source.subscribe((event) => {
		if (event.$type === "emojiLibraryEvent") {
			library().set(event.library);

			return;
		}

		if (event.$type !== "emojiEvent") return;

		catalogs.get(event.catalog.community)?.set(event.catalog);

		batch(() => {
			for (const [uri, [read, write]] of sightings) {
				if (repoOfUri(uri) !== event.catalog.community) continue;

				const kind = untrack(read).kind;

				if (kind !== "found" && kind !== "missing") continue;

				const emoji = emojiIn(event.catalog.emojis, uri);

				write(emoji ? { kind: "found", emoji } : { kind: "missing" });
			}
		});

		if (event.catalog.community === viewer()) {
			patchLibrary((current) => ({ ...current, own: event.catalog }));
		}
	});

	const patch = (
		community: Did,
		change: (current: EmojiCatalogView) => EmojiCatalogView,
	) => {
		const entry = catalogs.get(community);
		const current = entry?.value();

		if (entry && current) entry.set(change(current));
	};

	const withEmoji = (current: EmojiCatalogView, emoji: EmojiView) => {
		return {
			...current,
			emojis: current.emojis.some((entry) => entry.id === emoji.id)
				? current.emojis.map((entry) => (entry.id === emoji.id ? emoji : entry))
				: [...current.emojis, emoji],
		};
	};

	const withPack = (current: EmojiCatalogView, pack: EmojiPackView) => {
		return {
			...current,
			packs: current.packs.some((entry) => entry.id === pack.id)
				? current.packs.map((entry) => (entry.id === pack.id ? pack : entry))
				: [...current.packs, pack],
		};
	};

	const own = () => {
		return catalog(viewer());
	};

	const follows = () => {
		return library().value()?.follows ?? [];
	};

	const communityOf = (did: Did) => {
		return communities().find((entry) => entry.did === did);
	};

	const policy = (community: Did): CustomEmojiPolicy => {
		return emojiPolicy(communityOf(community)?.customEmoji);
	};

	const allows = (community: Did | undefined, uri: string) => {
		return !community || allowsEmojiUri(policy(community), community, uri);
	};

	const packOf = (emoji: EmojiView) => {
		return catalog(emoji.ref.owner)
			.value()
			?.packs.find((pack) => pack.emojis.includes(emoji.id));
	};

	const ownerLabel = (owner: EmojiOwner) => {
		return communityOf(owner.did)?.name ?? emojiAuthorName(owner);
	};

	const orderedFollows = () => {
		return orderByKeys(follows(), packOrder(), (follow) => follow.subject);
	};

	const orderedOwn = () => {
		const current = own().value() ?? library().value()?.own;

		if (!current) return undefined;

		return {
			...current,
			packs: orderByKeys(current.packs, packOrder(), (pack) => pack.id),
		};
	};

	const personal = (listed: readonly Did[] = []): EmojiScopeEntry[] => {
		return [
			{
				id: `own:${viewer()}`,
				label: OWN_EMOJI_LABEL,
				catalog: orderedOwn(),
				grouped: true,
			},
			...followedScope(orderedFollows(), {
				listed: (owner) => listed.includes(owner),
				packOf,
				ownerLabel,
			}),
		];
	};

	const scope = (community: Did | undefined): EmojiScopeEntry[] => {
		if (!community) return personal();

		const level = policy(community);

		if (level === "none") return [];

		const own: EmojiScopeEntry = {
			id: community,
			label: communityOf(community)?.name ?? "",
			catalog: catalog(community).value(),
			grouped: true,
		};

		if (level === "local") return [own];

		const others = communities()
			.filter((entry) => entry.did !== community)
			.map(
				(entry): EmojiScopeEntry => ({
					id: entry.did,
					label: entry.name,
					catalog: catalog(entry.did).value(),
					grouped: false,
				}),
			);

		return [
			own,
			...personal([community, ...others.map((entry) => entry.id as Did)]),
			...others,
		];
	};

	const buildIndex = (community: Did | undefined): EmojiIndex => {
		const rows: EmojiRow[] = [];
		const byId = new Map<string, EmojiView>();
		const byName = new Map<string, EmojiView>();

		for (const entry of scope(community)) {
			for (const emoji of entry.catalog?.emojis ?? []) {
				if (byId.has(emoji.id)) continue;

				byId.set(emoji.id, emoji);

				if (!byName.has(emoji.name)) byName.set(emoji.name, emoji);

				rows.push({ emoji, label: entry.label, entry: entry.id });
			}
		}

		return { rows, byId, byName };
	};

	const indexes = new Map<Did | "", Accessor<EmojiIndex>>();

	const emojiIndex = (community: Did | undefined) => {
		const key = community ?? "";
		const existing = indexes.get(key);

		if (existing) return existing();

		const created = createRoot(() => createMemo(() => buildIndex(community)));

		indexes.set(key, created);

		return created();
	};

	const available = (community: Did | undefined) => {
		return emojiIndex(community).rows;
	};

	const ownerCatalogOf = (owner: Did) => {
		const entry = catalogs.get(owner);

		if (!entry) catalogsAdded();

		return entry;
	};

	const loadedEmoji = (uri: string, owner: Did) => {
		const fromOwner = emojiIn(ownerCatalogOf(owner)?.value()?.emojis, uri);

		if (fromOwner) return fromOwner;

		if (owner === viewer()) {
			const fromLibrary = emojiIn(library().value()?.own.emojis, uri);

			if (fromLibrary) return fromLibrary;
		}

		for (const follow of follows()) {
			const match = emojiIn(follow.emojis, uri);

			if (match) return match;
		}

		return undefined;
	};

	const resolved = new Map<string, Accessor<EmojiView | undefined>>();

	const emojiByUri = (uri: string): Accessor<EmojiView | undefined> => {
		const existing = resolved.get(uri);

		if (existing) return existing;

		const owner = repoOfUri(uri);

		const created = createRoot(() =>
			createMemo(
				() => {
					const known = loadedEmoji(uri, owner);

					if (known || !owner) return known;

					const seen = sighting(uri)();

					if (seen.kind === "found") return seen.emoji;

					if (seen.kind === "catalog") {
						return emojiIn(catalog(owner).value()?.emojis, uri);
					}

					return undefined;
				},
				undefined,
				{ equals: sameEmoji },
			),
		);

		resolved.set(uri, created);

		return created;
	};

	const lookup = (id: string) => {
		return emojiByUri(id)();
	};

	const resume = () => {
		misses.clear();

		for (const load of catalogs.values()) void load.refresh();

		void library().refresh();

		if (batchUnsupported) return;

		for (const [uri, [read]] of sightings) {
			const kind = untrack(read).kind;

			if (kind !== "missing" && kind !== "failed") continue;

			retries.settle(missKey(uri));
			retries.settle(retryKey(uri));
			void enqueue(uri);
		}
	};

	const refreshMedia = (before: number) => {
		resume();

		if (batchUnsupported) return;

		for (const [uri, [read]] of sightings) {
			const seen = untrack(read);

			if (seen.kind !== "found") continue;

			const expiry = expiresAt(seen.emoji.image);

			if (expiry !== undefined && expiry <= before) void enqueue(uri);
		}
	};

	const ownerCatalog = (uri: string) => {
		const owner = repoOfUri(uri);

		return owner ? catalog(owner) : undefined;
	};

	const imageRefreshes = new Map<
		string,
		{ work: Promise<boolean>; settledAt?: number }
	>();

	const reloadCatalog = async (uri: string, load: EmojiCatalog) => {
		await load.refresh();

		const failure = untrack(load.error);

		if (failure) {
			log.warn("emoji image refresh failed", {
				code: classifyThrown(failure, { method: "emoji.getCatalog" }).code,
			});

			return false;
		}

		return untrack(emojiByUri(uri)) !== undefined;
	};

	const reloadImage = async (uri: string) => {
		const seen = sightingOf(uri);
		const kind = seen && untrack(seen).kind;

		if (kind && kind !== "catalog" && !batchUnsupported) {
			brokenImages.add(uri);
			await enqueue(uri).finally(() => brokenImages.delete(uri));

			const after = sightingOf(uri);

			if (after && untrack(after).kind !== "catalog") {
				return untrack(emojiByUri(uri)) !== undefined;
			}
		}

		const load = ownerCatalog(uri);

		return load ? reloadCatalog(uri, load) : false;
	};

	const refreshImage = (uri: string, src: string): Promise<boolean> => {
		const existing = imageRefreshes.get(src);

		if (
			existing &&
			(existing.settledAt === undefined ||
				Date.now() - existing.settledAt < EMOJI_WAKE_SPACING_MS)
		) {
			return existing.work;
		}

		const entry: { work: Promise<boolean>; settledAt?: number } = {
			work: reloadImage(uri).finally(() => {
				entry.settledAt = Date.now();
			}),
		};

		imageRefreshes.set(src, entry);

		return entry.work;
	};

	const settle = (load: EmojiCatalog): EmojiAvailability => {
		if (load.loading() || libraryLoad?.loading()) return "loading";
		if (load.error() === undefined) return "unavailable";

		return load.failures() > 1 ? "unavailable" : "loading";
	};

	const availability = (
		community: Did | undefined,
		uri: string,
	): EmojiAvailability => {
		if (!emojiRegistry.forUri(uri) || !allows(community, uri)) {
			return "unavailable";
		}

		const owner = repoOfUri(uri);

		if (!owner) return "unavailable";
		if (loadedEmoji(uri, owner)) return "unavailable";

		const seen = sighting(uri)();

		if (seen.kind === "catalog") return settle(catalog(owner));
		if (libraryLoad?.loading()) return "loading";
		if (seen.kind === "pending") return "loading";

		if (seen.kind === "failed") {
			return seen.failures > 1 ? "unavailable" : "loading";
		}

		return "unavailable";
	};

	const availabilityByName = (
		community: Did | undefined,
	): EmojiAvailability => {
		if (!community) return libraryLoad?.loading() ? "loading" : "unavailable";
		if (policy(community) === "none") return "unavailable";

		return settle(catalog(community));
	};

	const search = (community: Did | undefined, query: string, limit: number) => {
		return available(community)
			.flatMap((row) => {
				const rank = emojiNameRank(row.emoji.name, query);

				return rank === undefined ? [] : [{ row, rank }];
			})
			.sort((a, b) => a.rank - b.rank)
			.slice(0, limit)
			.map(({ row }) => suggestion(row.emoji, row.label));
	};

	const packs = (community: Did | undefined): EmojiPack[] => {
		const shown = new Set<string>();
		const result: EmojiPack[] = [];

		for (const entry of scope(community)) {
			const view = entry.catalog;

			if (!view) continue;

			const fresh = view.emojis.filter((emoji) => !shown.has(emoji.id));

			for (const emoji of fresh) shown.add(emoji.id);

			if (fresh.length === 0) continue;

			if (entry.grouped) {
				result.push(...pickerPacks({ ...view, emojis: fresh }, entry.label));

				continue;
			}

			result.push({
				id: `scope:${entry.id}`,
				name: entry.label,
				author: entry.author,
				emojis: sortedEmoji(fresh).map((emoji) => ({
					id: emoji.id,
					name: emoji.name,
					src: emoji.image,
				})),
			});
		}

		return result;
	};

	const resolve = (community: Did | undefined, uri: string) => {
		if (!emojiRegistry.forUri(uri) || !allows(community, uri)) return undefined;

		return emojiByUri(uri)();
	};

	const pickerEmoji = (
		community: Did | undefined,
		uri: string,
	): CustomEmoji | undefined => {
		const emoji = resolve(community, uri);

		return emoji && { id: emoji.id, name: emoji.name, src: emoji.image };
	};

	const find = (community: Did | undefined, name: string) => {
		if (community) catalog(community);

		const match = emojiIndex(community).byName.get(name);

		return match && (resolve(community, match.id) ?? match);
	};

	const suggestion = (
		emoji: EmojiView,
		sourceLabel?: string,
	): CustomEmojiSuggestion => {
		return {
			id: emoji.id,
			name: emoji.name,
			src: emoji.image,
			source: sourceLabel,
			cid: emoji.ref.cid,
			alt: emojiRegistry.altText(emoji),
			fallback: emojiRegistry.fallbackText(emoji),
		};
	};

	const mention = (
		community: Did | undefined,
		feature: { $type?: string } & Record<string, unknown>,
	): RichTextCustomEmoji | undefined => {
		const target = readEmojiFeature(feature);

		if (!target) return undefined;

		const emoji = resolve(community, target.uri);

		if (emoji) {
			return {
				id: emoji.id,
				name: emoji.name,
				src: emoji.image,
				alt: emojiRegistry.altText(emoji),
			};
		}

		return availability(community, target.uri) === "loading"
			? { id: target.uri, name: "", src: "", pending: true }
			: undefined;
	};

	const reactionShortcode = (community: Did | undefined, uri: string) => {
		if (!community || !allows(community, uri)) return undefined;

		const emoji = emojiIndex(community).byId.get(uri);

		if (!emoji || find(community, emoji.name)?.id !== uri) return undefined;

		return `:${emoji.name}:`;
	};

	const withFacets = (
		community: Did | undefined,
		text: string,
		facets: readonly Facet[],
		literals: readonly Facet["index"][] = [],
	) => {
		if (!community) return { text, facets: [...facets] };

		return attachEmojiFacets({
			text,
			facets: filterEmojiFacets(facets, (uri) => allows(community, uri)),
			lookup: (name) => find(community, name),
			registry: emojiRegistry,
			literals,
		});
	};

	const follow = async (subject: string) => {
		const view = await source.followEmoji({ subject });

		patchLibrary((current) => ({
			...current,
			follows: [
				...current.follows.filter((entry) => entry.subject !== subject),
				view,
			],
		}));

		return view;
	};

	const unfollow = async (subject: string) => {
		const existing = followOf(library().value(), subject);

		if (!existing) return;

		await source.unfollowEmoji({ rkey: existing.rkey });

		patchLibrary((current) => ({
			...current,
			follows: current.follows.filter((entry) => entry.rkey !== existing.rkey),
		}));
	};

	return {
		catalog,
		revalidateCatalog,
		own,
		library,
		follows: orderedFollows,
		followOf: (subject: string) => followOf(library().value(), subject),
		packFollowOf: (emoji: string) => packFollowOf(library().value(), emoji),
		follow,
		unfollow,
		policy,
		allows,
		scope,
		packs,
		find,
		lookup,
		emojiByUri,
		ownerCatalog,
		search,
		mention,
		reactionShortcode,
		resolve,
		pickerEmoji,
		resume,
		refreshMedia,
		refreshImage,
		availability,
		availabilityByName,
		suggestion,
		withFacets,
		upload: async (input: {
			community: Did;
			name: string;
			file: File;
			pack?: string;
		}) => {
			const emoji = await source.uploadEmoji(input);

			patch(input.community, (current) => {
				const next = withEmoji(current, emoji);

				if (!input.pack) return next;

				return {
					...next,
					packs: next.packs.map((pack) =>
						pack.id === input.pack && !pack.emojis.includes(emoji.id)
							? { ...pack, emojis: [...pack.emojis, emoji.id] }
							: pack,
					),
				};
			});

			return emoji;
		},
		rename: async (community: Did, emoji: string, name: string) => {
			const updated = await source.renameEmoji({ community, emoji, name });

			patch(community, (current) => ({
				...withEmoji(
					{
						...current,
						emojis: current.emojis.filter(
							(entry) => entry.id !== emoji || entry.id === updated.id,
						),
					},
					updated,
				),
				packs: current.packs.map((pack) => ({
					...pack,
					emojis: pack.emojis.map((id) => (id === emoji ? updated.id : id)),
				})),
			}));

			return updated;
		},
		remove: async (community: Did, emoji: string) => {
			await source.deleteEmoji({ community, emoji });

			patch(community, (current) => ({
				...current,
				emojis: current.emojis.filter((entry) => entry.id !== emoji),
				packs: current.packs.map((pack) => ({
					...pack,
					emojis: pack.emojis.filter((id) => id !== emoji),
				})),
			}));
		},
		createPack: async (community: Did, name: string, emojis: string[]) => {
			const pack = await source.createEmojiPack({ community, name, emojis });

			patch(community, (current) => withPack(current, pack));

			return pack;
		},
		updatePack: async (input: UpdateEmojiPackInput) => {
			const pack = await source.updateEmojiPack(input);

			patch(input.community, (current) => withPack(current, pack));

			return pack;
		},
		removePack: async (community: Did, pack: string) => {
			await source.deleteEmojiPack({ community, pack });

			patch(community, (current) => ({
				...current,
				packs: current.packs.filter((entry) => entry.id !== pack),
			}));
		},
	};
};
