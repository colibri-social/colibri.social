import { nextTid } from "@colibri-social/lib";
import type { Records } from "../records/records.js";
import type { Datetime, Did } from "../types.js";
import { EmojiError } from "./errors.js";
import {
	type BlobLocator,
	bestImage,
	collectionOfUri,
	type EmojiCatalogView,
	type EmojiPackView,
	rkeyOfUri,
	type StoredBlob,
	type WrittenRecord,
} from "./model.js";
import type { EmojiProvider, EmojiRegistry } from "./provider.js";
import { DEFAULT_EMOJI_PROVIDER } from "./registry.js";

export type PersonalEmojiDeps = {
	records: Records;
	viewer: Did;
	locate: BlobLocator;
	registry: EmojiRegistry;
	catalog: () => Promise<EmojiCatalogView>;
	publish: (catalog: EmojiCatalogView) => void;
};

const NAME_PATTERN = /^[a-z0-9_]{2,32}$/;
const PACK_NAME_MAX = 64;

const uriOf = (owner: Did, written: WrittenRecord) => {
	return `at://${owner}/${written.collection}/${written.rkey}`;
};

const now = () => {
	return new Date().toISOString() as Datetime;
};

export const createPersonalEmoji = (deps: PersonalEmojiDeps) => {
	const { records, viewer, locate, registry } = deps;
	const viewerCatalog = deps.catalog;
	const publishViewer = deps.publish;

	const providerOf = (id: string): EmojiProvider => {
		const provider = registry.get(id);

		if (!provider) throw new EmojiError("UnsupportedProvider");

		return provider;
	};

	const packProviderOf = (id: string) => {
		const provider = providerOf(id);
		const { writePack, writeMembership, collections } = provider;

		if (!writePack || !writeMembership || !collections.membership) {
			throw new EmojiError("UnsupportedProvider");
		}

		return {
			provider,
			writePack,
			writeMembership,
			membership: collections.membership,
		};
	};

	const put = async (written: WrittenRecord) => {
		const result = await records.repo.put(
			written.collection,
			written.rkey,
			written.value,
		);

		return { uri: uriOf(viewer, written), cid: result.cid };
	};

	const removeUri = (uri: string) => {
		return records.repo.delete(collectionOfUri(uri), rkeyOfUri(uri));
	};

	const stored = (blob: {
		ref: { $link: string };
		mimeType: string;
		size: number;
	}): StoredBlob => {
		return {
			cid: blob.ref.$link,
			mimeType: blob.mimeType,
			size: blob.size,
		};
	};

	const readBack = (written: WrittenRecord, uri: string, cid?: string) => {
		const view = registry.readItem({ uri, cid, value: written.value }, locate);

		if (!view) throw new EmojiError("UploadFailed");

		return view;
	};

	const checkName = (
		catalog: EmojiCatalogView,
		name: string,
		except?: string,
	) => {
		if (!NAME_PATTERN.test(name)) throw new EmojiError("InvalidName");

		if (
			catalog.emojis.some((emoji) => emoji.name === name && emoji.id !== except)
		) {
			throw new EmojiError("NameTaken");
		}
	};

	const checkPackName = (name: string) => {
		const trimmed = name.trim();

		if (!trimmed || trimmed.length > PACK_NAME_MAX) {
			throw new EmojiError("InvalidName");
		}

		return trimmed;
	};

	const membershipsIn = async (provider: EmojiProvider) => {
		const collection = provider.collections.membership;

		if (!collection) return [];

		return (await records.repo.list(collection)).flatMap((record) => {
			const value = record.value as { subject?: unknown; pack?: unknown };

			return typeof value.subject === "string" && typeof value.pack === "string"
				? [{ uri: record.uri, subject: value.subject, pack: value.pack }]
				: [];
		});
	};

	const dropOwned = async (
		catalog: EmojiCatalogView,
		ids: ReadonlySet<string>,
	) => {
		for (const provider of registry.providers) {
			for (const membership of await membershipsIn(provider)) {
				if (ids.has(membership.subject)) await removeUri(membership.uri);
			}
		}

		for (const id of ids) {
			if (catalog.emojis.some((emoji) => emoji.id === id)) await removeUri(id);
		}

		return {
			...catalog,
			emojis: catalog.emojis.filter((emoji) => !ids.has(emoji.id)),
			packs: catalog.packs.map((pack) => ({
				...pack,
				emojis: pack.emojis.filter((id) => !ids.has(id)),
			})),
		};
	};

	const writeMembers = async (
		pack: string,
		provider: ReturnType<typeof packProviderOf>,
		emojis: readonly string[],
	) => {
		const createdAt = now();

		for (const emoji of [...new Set(emojis)]) {
			await put(
				provider.writeMembership({
					owner: viewer,
					rkey: nextTid(),
					emoji,
					pack,
					createdAt,
				}),
			);
		}
	};

	return {
		upload: async (
			file: Blob,
			name: string,
			providerId?: string,
			packId?: string,
		) => {
			const catalog = await viewerCatalog();

			checkName(catalog, name);

			const provider = providerOf(providerId ?? DEFAULT_EMOJI_PROVIDER);

			const pack = packId
				? catalog.packs.find((entry) => entry.id === packId)
				: undefined;

			if (packId && !pack) throw new EmojiError("PackNotFound");

			if (pack && pack.provider !== provider.id) {
				throw new EmojiError("UnsupportedProvider");
			}

			const packProvider = pack ? packProviderOf(pack.provider) : undefined;
			const blob = await records.repo.upload(file);

			const written = provider.writeItem({
				owner: viewer,
				name,
				image: stored(blob),
				createdAt: now(),
			});

			const { uri, cid } = await put(written);
			const emoji = readBack(written, uri, cid);

			if (pack && packProvider) {
				await writeMembers(pack.id, packProvider, [uri]);
			}

			publishViewer({
				...catalog,
				emojis: [...catalog.emojis, emoji],
				packs: catalog.packs.map((entry) =>
					entry.id === pack?.id
						? { ...entry, emojis: [...entry.emojis, uri] }
						: entry,
				),
			});

			return emoji;
		},
		rename: async (uri: string, name: string) => {
			const catalog = await viewerCatalog();
			const emoji = catalog.emojis.find((entry) => entry.id === uri);

			if (!emoji) throw new EmojiError("EmojiNotFound");

			checkName(catalog, name, emoji.id);

			const provider = providerOf(emoji.ref.provider);
			const image = bestImage(emoji.images) ?? emoji.images[0];

			const written = provider.writeItem({
				owner: viewer,
				name,
				alt: emoji.alt,
				fallback: emoji.fallback,
				image: {
					cid: image?.cid ?? "",
					mimeType: image?.mimeType ?? "image/png",
					size: image?.size ?? 0,
				},
				createdAt: emoji.createdAt,
			});

			const previous = await records.repo.get(
				written.collection,
				rkeyOfUri(uri),
			);

			const value = {
				...((previous?.value as Record<string, unknown> | undefined) ?? {}),
				...written.value,
				...(previous?.value
					? { formats: (previous.value as Record<string, unknown>).formats }
					: {}),
			};

			const { uri: next, cid } = await put({ ...written, value });

			if (next !== uri) {
				const memberships = (await membershipsIn(provider)).filter(
					(membership) => membership.subject === uri,
				);

				if (memberships.length > 0) {
					const packs = packProviderOf(provider.id);

					for (const membership of memberships) {
						await put(
							packs.writeMembership({
								owner: viewer,
								rkey: rkeyOfUri(membership.uri),
								emoji: next,
								pack: membership.pack,
								createdAt: now(),
							}),
						);
					}
				}

				await removeUri(uri);
			}

			const renamed = readBack({ ...written, value }, next, cid);

			publishViewer({
				...catalog,
				emojis: catalog.emojis.map((entry) =>
					entry.id === uri ? renamed : entry,
				),
				packs: catalog.packs.map((pack) => ({
					...pack,
					emojis: pack.emojis.map((id) => (id === uri ? next : id)),
				})),
			});

			return renamed;
		},
		remove: async (uri: string) => {
			const catalog = await viewerCatalog();

			publishViewer(await dropOwned(catalog, new Set([uri])));
		},
		createPack: async (name: string, emojis: string[]) => {
			const catalog = await viewerCatalog();
			const provider = packProviderOf(DEFAULT_EMOJI_PROVIDER);
			const createdAt = now();
			const packName = checkPackName(name);

			const written = provider.writePack({
				owner: viewer,
				rkey: nextTid(),
				name: packName,
				createdAt,
			});

			const { uri } = await put(written);
			const known = new Set(catalog.emojis.map((emoji) => emoji.id));
			const members = [...new Set(emojis)].filter((id) => known.has(id));

			await writeMembers(uri, provider, members);

			const pack: EmojiPackView = {
				id: uri,
				provider: provider.provider.id,
				name: packName,
				emojis: members,
				createdAt,
			};

			publishViewer({ ...catalog, packs: [...catalog.packs, pack] });

			return pack;
		},
		updatePack: async (uri: string, name?: string, emojis?: string[]) => {
			const catalog = await viewerCatalog();
			const pack = catalog.packs.find((entry) => entry.id === uri);

			if (!pack) throw new EmojiError("PackNotFound");

			const provider = packProviderOf(pack.provider);
			let next = pack;

			if (name !== undefined) {
				const packName = checkPackName(name);

				await put(
					provider.writePack({
						owner: viewer,
						rkey: rkeyOfUri(uri),
						name: packName,
						description: pack.description,
						createdAt: pack.createdAt,
					}),
				);

				next = { ...next, name: packName };
			}

			if (emojis !== undefined) {
				for (const membership of await membershipsIn(provider.provider)) {
					if (membership.pack === uri) await removeUri(membership.uri);
				}

				const known = new Set(catalog.emojis.map((emoji) => emoji.id));
				const members = [...new Set(emojis)].filter((id) => known.has(id));

				await writeMembers(uri, provider, members);
				next = { ...next, emojis: members };
			}

			publishViewer({
				...catalog,
				packs: catalog.packs.map((entry) => (entry.id === uri ? next : entry)),
			});

			return next;
		},
		removePack: async (uri: string) => {
			const catalog = await viewerCatalog();
			const pack = catalog.packs.find((entry) => entry.id === uri);

			if (!pack) throw new EmojiError("PackNotFound");

			const provider = providerOf(pack.provider);

			for (const membership of await membershipsIn(provider)) {
				if (membership.pack === uri) await removeUri(membership.uri);
			}

			await removeUri(uri);

			publishViewer({
				...catalog,
				packs: catalog.packs.filter((entry) => entry.id !== uri),
			});
		},
	};
};
