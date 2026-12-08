import type { Did } from "../types.js";
import type { EmojiView } from "./model.js";

/**
 * Input for `emoji.upload`.
 */
export type UploadEmojiInput = {
	community: Did;
	/**
	 * The name without colons: lowercase letters, digits and underscores.
	 */
	name: string;
	file: Blob;
	/**
	 * The record URI of a pack to add the emoji to.
	 */
	pack?: string;
	/**
	 * The ID of the provider that writes the records. Defaults to Bluemoji.
	 */
	provider?: string;
};

/**
 * Input for `emoji.rename`. `emoji` is the record URI and `name` the new
 * name without colons.
 */
export type RenameEmojiInput = {
	community: Did;
	emoji: string;
	name: string;
};

/**
 * An emoji by its owner and record URI.
 */
export type EmojiTarget = { community: Did; emoji: string };

/**
 * Input for `emoji.createPack`. `emojis` are record URIs of the owner's
 * emoji.
 */
export type CreateEmojiPackInput = {
	community: Did;
	name: string;
	emojis: string[];
};

/**
 * Input for `emoji.updatePack`. `pack` is the record URI. `emojis`
 * replaces the whole list, in order. Fields you leave out keep their
 * current value.
 */
export type UpdateEmojiPackInput = {
	community: Did;
	pack: string;
	name?: string;
	emojis?: string[];
};

/**
 * A pack by its owner and record URI.
 */
export type EmojiPackTarget = { community: Did; pack: string };

/**
 * The result of `emoji.get`. `unreachable` lists repos that couldn't be
 * read.
 */
export type EmojiBatchView = {
	emojis: EmojiView[];
	unreachable: Did[];
};

/**
 * How many URIs to pass to `emoji.get` in one call.
 */
export const EMOJI_BATCH_LIMIT = 50;
