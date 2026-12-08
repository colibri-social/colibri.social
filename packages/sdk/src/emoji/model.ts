import type { Datetime, Did } from "../types.js";

export type EmojiFormat = "png" | "webp" | "gif" | "apng" | "lottie" | "other";

/**
 * One stored rendition of an emoji. `src` is a URL ready for an `<img>`.
 * `pixels` is the longest edge, when the provider fixes one.
 */
export type EmojiImage = {
	src: string;
	cid?: string;
	format: EmojiFormat;
	animated: boolean;
	mimeType?: string;
	size?: number;
	pixels?: number;
};

type EmojiRef = {
	provider: string;
	uri: string;
	owner: Did;
	cid?: string;
};

/**
 * A custom emoji, normalized from its provider's record. `id` is the
 * record URI. `image` is the URL of the best rendition. `fallback` is the
 * text to show where the image can't render.
 */
export type EmojiView = {
	id: string;
	ref: EmojiRef;
	name: string;
	alt?: string;
	fallback?: string;
	images: EmojiImage[];
	image: string;
	adultOnly?: boolean;
	createdBy?: Did;
	createdAt: Datetime;
};

/**
 * A named group of emoji. `id` is the record URI and `emojis` holds the
 * URIs of its emoji in the order they were added.
 */
export type EmojiPackView = {
	id: string;
	provider: string;
	name: string;
	description?: string;
	emojis: string[];
	createdBy?: Did;
	createdAt: Datetime;
};

/**
 * Every emoji and pack in one repo. `community` is the repo's DID, which
 * can also be an account.
 */
export type EmojiCatalogView = {
	community: Did;
	emojis: EmojiView[];
	packs: EmojiPackView[];
};

/**
 * The account or Space that holds an emoji or pack.
 */
export type EmojiOwner = {
	did: Did;
	kind: "user" | "community";
	handle?: string;
	displayName?: string;
	avatar?: string;
};

type EmojiFollowKind = "pack" | "emoji";

/**
 * Whether a followed pack or emoji resolves. `missing` means the owner
 * deleted it. `unreachable` means the owner's repo can't be read, for
 * example after the account was deactivated.
 */
export type EmojiFollowState = "available" | "missing" | "unreachable";

/**
 * A pack or emoji the account follows. `emojis` holds the pack's current
 * emoji, or the single emoji, and is empty unless `state` is `available`.
 */
export type EmojiFollowView = {
	uri: string;
	rkey: string;
	subject: string;
	kind: EmojiFollowKind;
	state: EmojiFollowState;
	owner: EmojiOwner;
	pack?: EmojiPackView;
	emojis: EmojiView[];
	createdAt: Datetime;
};

/**
 * The account's emoji library. `follows` is ordered oldest first.
 */
export type EmojiLibraryView = {
	own: EmojiCatalogView;
	follows: EmojiFollowView[];
};

/**
 * A blob after upload, as a provider stores it in a record.
 */
export type StoredBlob = {
	cid: string;
	mimeType: string;
	size: number;
};

/**
 * Builds the URL of a blob in a repo.
 */
export type BlobLocator = (blob: {
	did: Did;
	cid: string;
	mimeType?: string;
}) => string;

/**
 * A record a provider reads, as listed from a repo.
 */
export type ProviderRecord = {
	uri: string;
	cid?: string;
	value: unknown;
};

/**
 * A record a provider wants written to a repo.
 */
export type WrittenRecord = {
	collection: string;
	rkey: string;
	value: Record<string, unknown>;
};

const IMAGE_PREFERENCE: readonly EmojiFormat[] = [
	"webp",
	"apng",
	"gif",
	"png",
	"other",
];

/**
 * Picks the rendition to show, preferring WebP, then APNG, GIF and PNG.
 */
export const bestImage = (images: readonly EmojiImage[]) => {
	for (const format of IMAGE_PREFERENCE) {
		const match = images.find((image) => image.format === format && image.src);

		if (match) return match;
	}

	return undefined;
};

/**
 * Wraps a name in colons, as in `:wave:`.
 */
export const shortcodeOf = (name: string) => {
	return `:${name}:`;
};

/**
 * Strips the colons from a shortcode.
 */
export const bareName = (shortcode: string) => {
	return shortcode.replace(/^:+/, "").replace(/:+$/, "");
};

/**
 * Returns the record key of an AT URI.
 */
export const rkeyOfUri = (uri: string) => {
	return uri.split("/").at(-1) ?? "";
};

/**
 * Returns the collection of an AT URI, or an empty string for anything
 * else.
 */
export const collectionOfUri = (uri: string) => {
	return uri.startsWith("at://") ? (uri.slice(5).split("/")[1] ?? "") : "";
};

/**
 * Returns the repo DID of an AT URI, or an empty string for anything else.
 */
export const repoOfUri = (uri: string) => {
	return (uri.startsWith("at://") ? uri.slice(5).split("/")[0] : "") as Did;
};
