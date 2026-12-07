import type { Datetime, Did } from "@colibri-social/sdk";

export type EmojiFormat = "png" | "webp" | "gif" | "apng" | "lottie" | "other";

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

export type EmojiPackView = {
	id: string;
	provider: string;
	name: string;
	description?: string;
	emojis: string[];
	createdBy?: Did;
	createdAt: Datetime;
};

export type EmojiCatalogView = {
	community: Did;
	emojis: EmojiView[];
	packs: EmojiPackView[];
};

export type EmojiOwner = {
	did: Did;
	kind: "user" | "community";
	handle?: string;
	displayName?: string;
	avatar?: string;
};

type EmojiFollowKind = "pack" | "emoji";

export type EmojiFollowState = "available" | "missing" | "unreachable";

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

export type EmojiLibraryView = {
	own: EmojiCatalogView;
	follows: EmojiFollowView[];
};

export type StoredBlob = {
	cid: string;
	mimeType: string;
	size: number;
};

export type BlobLocator = (blob: {
	did: Did;
	cid: string;
	mimeType?: string;
}) => string;

export type ProviderRecord = {
	uri: string;
	cid?: string;
	value: unknown;
};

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

export const bestImage = (images: readonly EmojiImage[]) => {
	for (const format of IMAGE_PREFERENCE) {
		const match = images.find((image) => image.format === format && image.src);

		if (match) return match;
	}

	return undefined;
};

export const shortcodeOf = (name: string) => {
	return `:${name}:`;
};

export const bareName = (shortcode: string) => {
	return shortcode.replace(/^:+/, "").replace(/:+$/, "");
};

export const rkeyOfUri = (uri: string) => {
	return uri.split("/").at(-1) ?? "";
};

export const collectionOfUri = (uri: string) => {
	return uri.startsWith("at://") ? (uri.slice(5).split("/")[1] ?? "") : "";
};

export const repoOfUri = (uri: string) => {
	return (uri.startsWith("at://") ? uri.slice(5).split("/")[0] : "") as Did;
};
