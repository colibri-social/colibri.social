import type { Datetime, Did } from "../types.js";
import {
	type BlobLocator,
	bestImage,
	type EmojiCatalogView,
	type EmojiFollowState,
	type EmojiFollowView,
	type EmojiFormat,
	type EmojiImage,
	type EmojiLibraryView,
	type EmojiOwner,
	type EmojiPackView,
	type EmojiView,
	rkeyOfUri,
} from "./model.js";

export type WireCatalog = {
	owner: string;
	emojis: readonly WireEmoji[];
	packs: readonly WirePack[];
};

export type WireEmoji = {
	uri: string;
	cid?: string;
	provider: string;
	owner: string;
	name: string;
	alt?: string;
	fallback?: string;
	images: readonly {
		cid: string;
		format: string;
		mimeType?: string;
		size?: number;
		animated: boolean;
		pixels?: number;
	}[];
	adultOnly?: boolean;
	createdAt: string;
};

export type WirePack = {
	uri: string;
	provider: string;
	owner: string;
	name: string;
	description?: string;
	emojis: readonly string[];
	createdAt: string;
};

type WireOwner = {
	did: string;
	kind: string;
	handle?: string;
	displayName?: string;
	avatar?: string;
};

export type WireFollow = {
	uri: string;
	subject: string;
	kind: string;
	state: string;
	owner: WireOwner;
	pack?: WirePack;
	emojis?: readonly WireEmoji[];
	createdAt: string;
};

export type WireLibrary = {
	own: WireCatalog;
	follows: readonly WireFollow[];
};

const FORMATS: ReadonlySet<string> = new Set<EmojiFormat>([
	"png",
	"webp",
	"gif",
	"apng",
	"lottie",
	"other",
]);

export const emojiFromWire = (
	wire: WireEmoji,
	locate: BlobLocator,
): EmojiView | undefined => {
	const owner = wire.owner as Did;

	const images: EmojiImage[] = wire.images.map((image) => ({
		src: locate({ did: owner, cid: image.cid, mimeType: image.mimeType }),
		cid: image.cid,
		format: FORMATS.has(image.format) ? (image.format as EmojiFormat) : "other",
		animated: image.animated,
		mimeType: image.mimeType,
		size: image.size,
		pixels: image.pixels,
	}));

	const image = bestImage(images);

	if (!image) return undefined;

	return {
		id: wire.uri,
		ref: { provider: wire.provider, uri: wire.uri, owner, cid: wire.cid },
		name: wire.name,
		alt: wire.alt,
		fallback: wire.fallback,
		images,
		image: image.src,
		adultOnly: wire.adultOnly,
		createdAt: wire.createdAt as Datetime,
	};
};

export const packFromWire = (wire: WirePack): EmojiPackView => {
	return {
		id: wire.uri,
		provider: wire.provider,
		name: wire.name,
		description: wire.description,
		emojis: [...wire.emojis],
		createdAt: wire.createdAt as Datetime,
	};
};

export const catalogFromWire = (
	wire: WireCatalog,
	locate: BlobLocator,
): EmojiCatalogView => {
	return {
		community: wire.owner as Did,
		emojis: wire.emojis.flatMap((emoji) => {
			const view = emojiFromWire(emoji, locate);

			return view ? [view] : [];
		}),
		packs: wire.packs.map(packFromWire),
	};
};

const FOLLOW_STATES: ReadonlySet<string> = new Set<EmojiFollowState>([
	"available",
	"missing",
	"unreachable",
]);

const ownerFromWire = (wire: WireOwner): EmojiOwner => {
	return {
		did: wire.did as Did,
		kind: wire.kind === "community" ? "community" : "user",
		handle: wire.handle,
		displayName: wire.displayName,
		avatar: wire.avatar,
	};
};

export const followFromWire = (
	wire: WireFollow,
	locate: BlobLocator,
): EmojiFollowView => {
	return {
		uri: wire.uri,
		rkey: rkeyOfUri(wire.uri),
		subject: wire.subject,
		kind: wire.kind === "pack" ? "pack" : "emoji",
		state: FOLLOW_STATES.has(wire.state)
			? (wire.state as EmojiFollowState)
			: "unreachable",
		owner: ownerFromWire(wire.owner),
		pack: wire.pack ? packFromWire(wire.pack) : undefined,
		emojis: (wire.emojis ?? []).flatMap((emoji) => {
			const view = emojiFromWire(emoji, locate);

			return view ? [view] : [];
		}),
		createdAt: wire.createdAt as Datetime,
	};
};

export const libraryFromWire = (
	wire: WireLibrary,
	locate: BlobLocator,
): EmojiLibraryView => {
	return {
		own: catalogFromWire(wire.own, locate),
		follows: wire.follows.map((follow) => followFromWire(follow, locate)),
	};
};
