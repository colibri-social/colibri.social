import {
	ColibriError,
	colibri,
	createLogger,
	nextTid,
} from "@colibri-social/lib";
import type { LiveEvent } from "../events.js";
import type { PreferencesSpace } from "../preferences/space.js";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { Datetime, Did } from "../types.js";
import { EmojiError, emojiFailure } from "./errors.js";
import { emojiBlobLocator } from "./locator.js";
import type {
	BlobLocator,
	EmojiCatalogView,
	EmojiFollowView,
	EmojiLibraryView,
	EmojiPackView,
	EmojiView,
} from "./model.js";
import { createPersonalEmoji } from "./personal.js";
import type { EmojiRegistry } from "./provider.js";
import { emojiRegistry } from "./registry.js";
import type {
	CreateEmojiPackInput,
	EmojiBatchView,
	EmojiPackTarget,
	EmojiTarget,
	RenameEmojiInput,
	UpdateEmojiPackInput,
	UploadEmojiInput,
} from "./types.js";
import {
	catalogFromWire,
	emojiFromWire,
	followFromWire,
	libraryFromWire,
	packFromWire,
	type WireCatalog,
	type WireEmoji,
	type WireFollow,
	type WireLibrary,
	type WirePack,
} from "./wire.js";

/**
 * Options for `Emoji`. `ColibriClient` builds one for you as
 * `client.emoji`.
 */
export type EmojiOptions = {
	transport: Transport;
	records: Records;
	space: PreferencesSpace;
	/**
	 * Builds image URLs from blobs. Defaults to the AppView's blob endpoint.
	 */
	locate?: BlobLocator;
	/**
	 * The emoji providers to read and write. Defaults to Bluemoji only.
	 */
	registry?: EmojiRegistry;
	/**
	 * Called when the account's own emoji catalog changes through this
	 * instance.
	 */
	onCatalog?: (catalog: EmojiCatalogView) => void;
};

const log = createLogger("emoji");

const now = () => {
	return new Date().toISOString() as Datetime;
};

/**
 * Custom emoji of Spaces and accounts, plus the account's emoji library.
 *
 * Every write takes a `community`. Pass a Space DID to manage the Space's
 * emoji through the AppView, which needs the `community.manage`
 * permission. Pass the account's own DID to write the records straight to
 * its repo. Failures throw an `EmojiError` with an `EmojiErrorCode`, or a
 * `ColibriError` for anything else.
 */
export class Emoji {
	private transport: Transport;
	private records: Records;
	private space: PreferencesSpace;
	private viewer: Did;
	private own: EmojiCatalogView | undefined;
	private onCatalog: (catalog: EmojiCatalogView) => void;
	private personal: ReturnType<typeof createPersonalEmoji>;

	/**
	 * Builds image URLs from blobs.
	 */
	readonly locate: BlobLocator;
	/**
	 * The emoji providers this instance reads and writes.
	 */
	readonly registry: EmojiRegistry;

	constructor(options: EmojiOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.space = options.space;
		this.viewer = options.transport.did as Did;
		this.locate = options.locate ?? emojiBlobLocator(options.transport.appView);
		this.registry = options.registry ?? emojiRegistry;
		this.onCatalog = options.onCatalog ?? (() => {});

		this.personal = createPersonalEmoji({
			records: this.records,
			viewer: this.viewer,
			locate: this.locate,
			registry: this.registry,
			catalog: this.viewerCatalog,
			publish: this.publish,
		});
	}

	/**
	 * Feeds a live event in, to keep the cached catalog of the account's own
	 * emoji current.
	 */
	observe = (event: LiveEvent) => {
		if (
			event.$type === "emojiEvent" &&
			event.catalog.community === this.viewer
		) {
			this.own = event.catalog;
		}

		if (event.$type === "emojiLibraryEvent") this.own = event.library.own;
	};

	/**
	 * Lists the emoji and packs in a Space's or an account's repo.
	 */
	list = (owner: Did): Promise<EmojiCatalogView> => {
		return this.call(colibri.emoji.getCatalog.main.nsid, () =>
			this.fetchCatalog(owner),
		);
	};

	/**
	 * Gets emoji by record URI, from any repo and provider. URIs that name no
	 * emoji are left out. `unreachable` lists repos that couldn't be read.
	 * Split long lists into chunks of `EMOJI_BATCH_LIMIT`.
	 */
	get = (uris: readonly string[]): Promise<EmojiBatchView> => {
		return this.call(colibri.emoji.getEmojis.main.nsid, async () => {
			const result = await this.transport.query(colibri.emoji.getEmojis.main, {
				params: { uris: [...uris] },
			});

			return {
				emojis: result.emojis.flatMap((emoji) => {
					const view = emojiFromWire(emoji, this.locate);

					return view ? [view] : [];
				}),
				unreachable: (result.unreachable ?? []) as Did[],
			};
		});
	};

	/**
	 * Adds a custom emoji. The image goes to the owner's repo.
	 */
	upload = (input: UploadEmojiInput): Promise<EmojiView> => {
		return this.call(colibri.emoji.upload.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.upload(
					input.file,
					input.name,
					input.provider,
					input.pack,
				);
			}

			const result = await this.transport.procedure(colibri.emoji.upload.main, {
				params: {
					community: input.community,
					name: input.name,
					pack: input.pack,
					provider: input.provider,
				},
				raw: { data: input.file, encoding: input.file.type || "image/png" },
			});

			return this.emojiOf(result.emoji, "UploadFailed");
		});
	};

	/**
	 * Renames a custom emoji. Providers that key records by name move the
	 * record, so the returned emoji can have a new URI.
	 */
	rename = (input: RenameEmojiInput): Promise<EmojiView> => {
		return this.call(colibri.emoji.rename.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.rename(input.emoji, input.name);
			}

			const result = await this.transport.procedure(colibri.emoji.rename.main, {
				body: input,
			});

			return this.emojiOf(result.emoji, "EmojiNotFound");
		});
	};

	/**
	 * Deletes a custom emoji and removes it from the owner's packs. Copies
	 * other people made stay in their repos.
	 */
	delete = (input: EmojiTarget): Promise<void> => {
		return this.call(colibri.emoji.delete.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.remove(input.emoji);
			}

			await this.transport.procedure(colibri.emoji.delete.main, {
				body: input,
			});
		});
	};

	/**
	 * Creates a pack from emoji the owner already has.
	 */
	createPack = (input: CreateEmojiPackInput): Promise<EmojiPackView> => {
		return this.call(colibri.emoji.createPack.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.createPack(input.name, input.emojis);
			}

			const result = await this.transport.procedure(
				colibri.emoji.createPack.main,
				{ body: input },
			);

			return packFromWire(result.pack as WirePack);
		});
	};

	/**
	 * Renames a pack or replaces its emoji.
	 */
	updatePack = (input: UpdateEmojiPackInput): Promise<EmojiPackView> => {
		return this.call(colibri.emoji.updatePack.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.updatePack(input.pack, input.name, input.emojis);
			}

			const result = await this.transport.procedure(
				colibri.emoji.updatePack.main,
				{ body: input },
			);

			return packFromWire(result.pack as WirePack);
		});
	};

	/**
	 * Deletes a pack. The emoji in it stay.
	 */
	deletePack = (input: EmojiPackTarget): Promise<void> => {
		return this.call(colibri.emoji.deletePack.main.nsid, async () => {
			if (input.community === this.viewer) {
				return this.personal.removePack(input.pack);
			}

			await this.transport.procedure(colibri.emoji.deletePack.main, {
				body: input,
			});
		});
	};

	/**
	 * Gets the account's emoji library: its own emoji and packs, plus
	 * everything it follows.
	 */
	library = (): Promise<EmojiLibraryView> => {
		return this.call(colibri.emoji.getLibrary.main.nsid, async () => {
			const result = await this.transport.query(colibri.emoji.getLibrary.main);

			const library = libraryFromWire(
				result.library as WireLibrary,
				this.locate,
			);

			this.own = library.own;

			return library;
		});
	};

	/**
	 * Follows a pack or a single emoji by its record URI. Writes the follow
	 * to the account's preferences space, then tells the AppView. If the
	 * AppView refuses, the record is removed again.
	 */
	follow = (input: { subject: string }): Promise<EmojiFollowView> => {
		return this.call(colibri.emoji.putFollow.main.nsid, async () => {
			const rkey = nextTid();
			const createdAt = now();
			const target = this.followTarget(rkey);

			await this.space.write(() =>
				this.records.space.put(target, {
					subject: input.subject,
					createdAt,
				}),
			);

			try {
				const result = await this.transport.procedure(
					colibri.emoji.putFollow.main,
					{ body: { rkey, subject: input.subject, createdAt } },
				);

				if (!result.follow) throw new EmojiError("EmojiNotFound");

				return followFromWire(result.follow as WireFollow, this.locate);
			} catch (error) {
				await this.records.space.delete(target).catch(() => {});

				throw error;
			}
		});
	};

	/**
	 * Unfollows, by the record key of the follow.
	 */
	unfollow = (input: { rkey: string }): Promise<void> => {
		return this.call(colibri.emoji.putFollow.main.nsid, async () => {
			await this.records.space.delete(this.followTarget(input.rkey));

			await this.transport.procedure(colibri.emoji.putFollow.main, {
				body: { rkey: input.rkey },
			});
		});
	};

	private call = async <T>(method: string, run: () => Promise<T>) => {
		try {
			return await run();
		} catch (error) {
			const failure = emojiFailure(error, method);

			if (failure instanceof ColibriError) {
				log.warn("emoji request failed", { method, code: failure.code });
			}

			throw failure;
		}
	};

	private fetchCatalog = async (owner: Did) => {
		const result = await this.transport.query(colibri.emoji.getCatalog.main, {
			params: { owner },
		});

		const catalog = catalogFromWire(result.catalog as WireCatalog, this.locate);

		if (owner === this.viewer) this.own = catalog;

		return catalog;
	};

	private viewerCatalog = async () => {
		return this.own ?? (await this.fetchCatalog(this.viewer));
	};

	private publish = (catalog: EmojiCatalogView) => {
		this.own = catalog;
		this.onCatalog(catalog);
	};

	private emojiOf = (
		wire: unknown,
		missing: "UploadFailed" | "EmojiNotFound",
	) => {
		const emoji = emojiFromWire(wire as WireEmoji, this.locate);

		if (!emoji) throw new EmojiError(missing);

		return emoji;
	};

	private followTarget = (rkey: string) => {
		return {
			space: this.space.space,
			collection: colibri.emoji.follow.$nsid,
			rkey,
		};
	};
}
