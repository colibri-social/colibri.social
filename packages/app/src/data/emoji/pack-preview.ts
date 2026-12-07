import {
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import type { Did, ProfileView } from "@colibri-social/sdk";
import type { EmojiPackCardOwner, EmojiPackCardPack } from "@colibri-social/ui";
import {
	type Accessor,
	batch,
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	untrack,
} from "solid-js";
import { displayNameOf } from "../adapters/authors";
import { type DataStore, useData } from "../store";
import { type PackTarget, type SharedPack, sharedPackIn } from "./shared-pack";

const log = createLogger("pack-preview");

const FALLBACK_OWNER_NAME = "Someone on Colibri";

const OWNER_METHOD = "actor.getProfile";

export const PACK_OWNER_TIMEOUT_MS = 8_000;

export type PackPreviewState = "loading" | "failed" | "missing" | "ready";

const owners = new WeakMap<DataStore, Map<Did, Promise<EmojiPackCardOwner>>>();

const settledOwners = new WeakMap<DataStore, Map<Did, EmojiPackCardOwner>>();

const settledFor = (data: DataStore) => {
	let cache = settledOwners.get(data);

	if (!cache) {
		cache = new Map();
		settledOwners.set(data, cache);
	}

	return cache;
};

const INVALID_HANDLE = "handle.invalid";

const resolvedHandle = (handle: string | undefined) => {
	return handle && handle !== INVALID_HANDLE ? handle : "";
};

const ownerFromProfile = (profile: ProfileView): EmojiPackCardOwner => {
	return {
		did: profile.did,
		name: displayNameOf(profile),
		handle: resolvedHandle(profile.handle),
		avatarSrc: profile.avatar,
	};
};

const fallbackOwner = (did: Did): EmojiPackCardOwner => {
	return { did, name: FALLBACK_OWNER_NAME, handle: "" };
};

const withinTimeout = (request: Promise<EmojiPackCardOwner>) => {
	return new Promise<EmojiPackCardOwner>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new ColibriError({ code: "Timeout", method: OWNER_METHOD })),
			PACK_OWNER_TIMEOUT_MS,
		);

		request.then(resolve, reject).finally(() => clearTimeout(timer));
	});
};

const fetchOwner = async (
	data: DataStore,
	did: Did,
): Promise<EmojiPackCardOwner> => {
	try {
		return ownerFromProfile(await data.source.getProfile(did));
	} catch (error) {
		try {
			const community = await data.source.getCommunity(did);

			return {
				did,
				name: community.name,
				handle: resolvedHandle(community.handle),
				avatarSrc: community.picture,
			};
		} catch {
			log.warn("loading a pack owner failed", {
				code: classifyThrown(error, { method: OWNER_METHOD }).code,
			});

			return fallbackOwner(did);
		}
	}
};

const loadOwner = (data: DataStore, did: Did) => {
	let cache = owners.get(data);

	if (!cache) {
		cache = new Map();
		owners.set(data, cache);
	}

	const cached = cache.get(did);

	if (cached) return cached;

	const forget = () => {
		if (owners.get(data)?.get(did) === request) owners.get(data)?.delete(did);
	};

	const request: Promise<EmojiPackCardOwner> = withinTimeout(
		fetchOwner(data, did),
	).then(
		(owner) => {
			if (owner.handle) settledFor(data).set(did, owner);
			else forget();

			return owner;
		},
		(error: unknown) => {
			forget();

			log.warn("loading a pack owner failed", {
				code: classifyThrown(error, { method: OWNER_METHOD }).code,
			});

			return fallbackOwner(did);
		},
	);

	cache.set(did, request);

	return request;
};

export const createFetchedOwner = (
	data: DataStore,
	did: Accessor<Did | undefined>,
): Accessor<EmojiPackCardOwner | undefined> => {
	const initial = untrack(did);

	const [owner, setOwner] = createSignal<EmojiPackCardOwner | undefined>(
		initial ? settledFor(data).get(initial) : undefined,
	);

	createEffect(() => {
		const current = did();

		if (!current) return;

		const known = settledFor(data).get(current);

		if (known) {
			setOwner(known);

			return;
		}

		let live = true;

		onCleanup(() => {
			live = false;
		});

		void loadOwner(data, current).then((value) => {
			if (live) setOwner(value);
		});
	});

	return () => {
		const current = did();
		const value = owner();

		return current && value?.did === current ? value : undefined;
	};
};

export const knownOwner = (
	data: DataStore,
	did: Did,
): EmojiPackCardOwner | undefined => {
	if (did === data.viewer.did) return ownerFromProfile(data.viewer);

	const community = (data.communities.value() ?? []).find(
		(entry) => entry.did === did,
	);

	return community
		? {
				did,
				name: community.name,
				handle: resolvedHandle(community.handle),
				avatarSrc: community.picture,
			}
		: undefined;
};

const samePack = (a: PackTarget | undefined, b: PackTarget) => {
	return !!a && a.did === b.did && a.rkey === b.rkey;
};

const packFollows = (data: DataStore) => {
	return {
		isFollowed: (shared: SharedPack) => !!data.emoji.followOf(shared.pack.id),
		set: async (shared: SharedPack, follow: boolean) => {
			if (follow) await data.emoji.follow(shared.pack.id);
			else await data.emoji.unfollow(shared.pack.id);
		},
	};
};

export const usePackPreview = (target: Accessor<PackTarget | undefined>) => {
	const data = useData();
	const follows = packFollows(data);

	const catalog = () => {
		const current = target();

		return current ? data.emoji.catalog(current.did) : undefined;
	};

	const shared = createMemo(() => {
		const current = target();

		return current ? sharedPackIn(catalog()?.value(), current) : undefined;
	});

	const [confirmedMissing, setConfirmedMissing] = createSignal<PackTarget>();

	const unconfirmedMiss = () => {
		const current = target();
		const entry = catalog();

		return (
			!!current &&
			!!entry &&
			!shared() &&
			!entry.loading() &&
			!entry.error() &&
			!samePack(confirmedMissing(), current)
		);
	};

	createEffect(
		on(target, (current) => {
			if (!current) return;

			const openedAt = Date.now();

			createEffect(() => {
				if (!unconfirmedMiss()) return;

				untrack(() => {
					batch(() => {
						data.emoji.revalidateCatalog(current.did, openedAt);
						setConfirmedMissing(current);
					});
				});
			});
		}),
	);

	const fetchedOwner = createFetchedOwner(data, () => {
		const current = target();

		return current && !knownOwner(data, current.did) ? current.did : undefined;
	});

	const owner = () => {
		const current = target();

		if (!current) return undefined;

		return knownOwner(data, current.did) ?? fetchedOwner();
	};

	const own = () => {
		return target()?.did === data.viewer.did;
	};

	const followed = () => {
		const current = shared();

		return current ? follows.isFollowed(current) : false;
	};

	const setFollowed = async (follow: boolean) => {
		const current = target();
		const pack = shared();

		if (!current || !pack) return;

		try {
			await follows.set(pack, follow);
		} catch (error) {
			log.warn("updating a shared pack follow failed", {
				code: classifyThrown(error, {
					method: "emoji.putFollow",
				}).code,
			});

			throw error;
		}
	};

	const pack = createMemo((): EmojiPackCardPack | undefined => {
		const current = shared();
		const by = owner();

		if (!current || !by) return undefined;

		return {
			name: current.pack.name,
			description: current.pack.description,
			owner: by,
			total: current.emojis.length,
			emojis: current.emojis.map((emoji) => ({
				id: emoji.id,
				name: emoji.name,
				src: emoji.image,
			})),
		};
	});

	const state = (): PackPreviewState => {
		const entry = catalog();

		if (!target()) return "missing";
		if (shared()) return pack() ? "ready" : "loading";
		if (entry?.loading()) return "loading";
		if (entry?.error()) return "failed";
		if (unconfirmedMiss()) return "loading";

		return "missing";
	};

	return {
		state,
		pack,
		own,
		followed,
		setFollowed,
		retry: () => void catalog()?.refresh(),
	};
};
