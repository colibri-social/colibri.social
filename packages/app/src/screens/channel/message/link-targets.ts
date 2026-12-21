import {
	channelSpaceRef,
	clientOrigin,
	isChannelSpace,
	isThreadSpace,
	parseSpace,
	parseSpaceRecordUri,
	threadSpaceRef,
} from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "@colibri-social/sdk";
import {
	isAtUri,
	parseEmojiPackShareUrl,
	type RichTextLinkTarget,
	recordExplorerHref,
} from "@colibri-social/ui";
import { DEFAULT_EMOJI_PROVIDER, emojiRegistry } from "../../../data/emoji";
import { skeyOf } from "../../../data/ids";
import { webtileName } from "../../../data/webtiles";
import { routeFromLink } from "../../../native/deep-links";
import { channelPath, type Layer, packPath } from "../../../shell/layers";

const MOJI_BLUE_HOSTS = new Set(["moji.blue", "www.moji.blue"]);
const TILE_COLLECTION = "ing.dasl.masl";
const APPMOSPHERE_HOST = "appmosphe.re";

const APPMOSPHERE_HOSTS = new Set([
	APPMOSPHERE_HOST,
	`www.${APPMOSPHERE_HOST}`,
]);

type PackSummary = { name?: string };

export type PackLinkTarget = { did: string; rkey: string };
export type WebtileUri = `at://${string}/ing.dasl.masl/${string}`;

const tileUri = (repo: string, rkey: string): WebtileUri => {
	return `at://${repo}/${TILE_COLLECTION}/${rkey}`;
};

export type LinkTargetContext = {
	space: string;
	threadChannel?: (thread: string) => string | undefined;
	pack?: (target: PackLinkTarget) => PackSummary | undefined;
	webtiles?: boolean;
};

type ChannelRecord = {
	space: string;
	channel: string;
	channelType: string;
	thread?: string;
	message?: string;
};

const decode = (part: string | undefined) => {
	if (part === undefined) return undefined;

	try {
		return decodeURIComponent(part);
	} catch {
		return undefined;
	}
};

const isDid = (value: string | undefined): value is string => {
	return !!value && /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/.test(value);
};

const isPackCollection = (collection: string | undefined) => {
	return (
		!!collection &&
		emojiRegistry.providers.some(
			(provider) => provider.collections.pack === collection,
		)
	);
};

const mojiBluePack = (uri: string): PackLinkTarget | undefined => {
	let url: URL;

	try {
		url = new URL(uri);
	} catch {
		return undefined;
	}

	if (url.protocol !== "https:" || !MOJI_BLUE_HOSTS.has(url.hostname)) {
		return undefined;
	}

	const [head, did, rkey, ...rest] = url.pathname.split("/").filter(Boolean);
	const decodedDid = decode(did);
	const decodedRkey = decode(rkey);

	if (head !== "packs" || rest.length > 0) return undefined;
	if (!isDid(decodedDid) || !decodedRkey) return undefined;

	return { did: decodedDid, rkey: decodedRkey };
};

const atUriPack = (uri: string): PackLinkTarget | undefined => {
	if (!isAtUri(uri)) return undefined;

	const [did, collection, rkey, ...rest] = uri.slice(5).split("/");

	if (!isDid(did) || !isPackCollection(collection) || !rkey) return undefined;

	return rest.length === 0 ? { did, rkey } : undefined;
};

const routePack = (uri: string): PackLinkTarget | undefined => {
	const layer = routeFromLink(uri)?.layers.find(
		(entry) => entry.kind === "pack",
	);

	return layer?.kind === "pack"
		? { did: layer.did, rkey: layer.rkey }
		: undefined;
};

const atUriTileTarget = (uri: string): WebtileUri | undefined => {
	if (!isAtUri(uri)) return undefined;

	const [repo, collection, rkey, ...rest] = uri.slice(5).split("/");

	if (!repo || collection !== TILE_COLLECTION || !rkey || rest.length > 0) {
		return undefined;
	}

	return tileUri(repo, rkey);
};

const appmosphereTileTarget = (uri: string): WebtileUri | undefined => {
	let url: URL;

	try {
		url = new URL(uri);
	} catch {
		return undefined;
	}

	if (url.protocol !== "https:" || !APPMOSPHERE_HOSTS.has(url.hostname)) {
		return undefined;
	}

	const [actor, rkey, ...rest] = url.pathname.split("/").filter(Boolean);
	const decodedActor = decode(actor);
	const decodedRkey = decode(rkey);

	if (!decodedActor?.startsWith("@") || !decodedRkey || rest.length > 0) {
		return undefined;
	}

	const repo = decodedActor.slice(1);

	return repo ? tileUri(repo, decodedRkey) : undefined;
};

const appmosphereHref = (tile: WebtileUri): string => {
	const [repo, , rkey] = tile.slice(5).split("/");

	return `https://${APPMOSPHERE_HOST}/@${repo}/${encodeURIComponent(rkey)}`;
};

export const webtileLinkOf = (uri: string): WebtileUri | undefined => {
	return atUriTileTarget(uri) ?? appmosphereTileTarget(uri);
};

export const packLinkTarget = (uri: string): PackLinkTarget | undefined => {
	return (
		parseEmojiPackShareUrl(uri) ??
		routePack(uri) ??
		mojiBluePack(uri) ??
		atUriPack(uri)
	);
};

const messageOf = (layer: Layer | undefined) => {
	const value = (layer as { message?: unknown } | undefined)?.message;

	return typeof value === "string" && value.length > 0 ? value : undefined;
};

const routeRecord = (uri: string): ChannelRecord | undefined => {
	const route = routeFromLink(uri);

	const layer = route?.layers.findLast(
		(entry) => entry.kind === "chat" || entry.kind === "thread",
	);

	if (layer?.kind !== "chat" && layer?.kind !== "thread") return undefined;

	const record: ChannelRecord = {
		space: layer.space,
		channel: layer.channel,
		channelType: layer.channelType ?? "",
	};

	if (layer.kind === "thread") record.thread = layer.thread;

	const message = messageOf(layer);

	if (message) record.message = message;

	return record;
};

const spaceTypeOf = (ref: string) => {
	const parts = ref.split("/");

	return parts[parts.length - 2] ?? "";
};

const atUriRecord = (
	uri: string,
	context: LinkTargetContext,
): ChannelRecord | undefined => {
	if (!isAtUri(uri)) return undefined;

	const recordUri = parseSpaceRecordUri(uri);

	if (recordUri && recordUri.collection !== MESSAGE_COLLECTION) {
		return undefined;
	}

	const space = recordUri?.space ?? uri;
	const parsed = parseSpace(space);

	if (!parsed || !isDid(parsed.authority)) return undefined;

	const { authority, type, skey } = parsed;
	const message = recordUri?.rkey;

	if (isChannelSpace(space)) {
		return { space: authority, channel: skey, channelType: type, message };
	}

	if (!isThreadSpace(space) || authority !== context.space) return undefined;

	const parent = context.threadChannel?.(space);

	if (!parent) return undefined;

	return {
		space: authority,
		channel: skeyOf(parent),
		channelType: spaceTypeOf(parent),
		thread: skey,
		message,
	};
};

const recordPath = (record: ChannelRecord) => {
	const channel = channelPath({
		space: record.space,
		channel: record.channel,
		channelType: record.channelType || undefined,
	});

	const base = record.thread
		? `${channel}/t/${encodeURIComponent(record.thread)}`
		: channel;

	return record.message
		? `${base}/m/${encodeURIComponent(record.message)}`
		: base;
};

const withUri = <T extends RichTextLinkTarget>(
	target: T,
	uri: string | undefined,
): T => {
	return uri ? { ...target, uri } : target;
};

const recordTarget = (
	record: ChannelRecord,
	href: string,
	context: LinkTargetContext,
	source?: string,
): RichTextLinkTarget => {
	const foreign = record.space !== context.space;

	if (record.message) {
		const target: RichTextLinkTarget = {
			kind: "message",
			space: record.space,
			channel: record.channel,
			rkey: record.message,
			href,
		};

		if (record.thread) target.thread = record.thread;
		if (foreign) target.foreign = true;

		return withUri(target, source);
	}

	if (record.thread) {
		return withUri(
			{
				kind: "thread",
				channel: record.channel,
				thread: record.thread,
				href,
				...(foreign ? { space: record.space } : {}),
			},
			threadSpaceRef(record.space, record.thread),
		);
	}

	if (!source && !foreign) return { kind: "internal", href };

	const uri = channelSpaceRef(record.space, record.channelType, record.channel);

	return withUri(
		foreign
			? {
					kind: "channel",
					channel: record.channel,
					space: record.space,
					href,
				}
			: { kind: "channel", channel: record.channel },
		uri,
	);
};

const packUri = (pack: PackLinkTarget, source: string) => {
	if (atUriPack(source)) return source;

	const collection = emojiRegistry.get(DEFAULT_EMOJI_PROVIDER)?.collections
		.pack;

	return collection ? `at://${pack.did}/${collection}/${pack.rkey}` : undefined;
};

const packTarget = (
	pack: PackLinkTarget,
	context: LinkTargetContext,
	source: string,
): RichTextLinkTarget => {
	const summary = context.pack?.(pack);

	const target: RichTextLinkTarget = {
		kind: "pack",
		did: pack.did,
		rkey: pack.rkey,
		href: `${clientOrigin()}${packPath(pack)}`,
	};

	const uri = packUri(pack, source);

	if (uri) target.uri = uri;

	if (summary?.name) target.name = summary.name;

	return target;
};

const webtileTarget = (tile: WebtileUri): RichTextLinkTarget => {
	const target: RichTextLinkTarget = {
		kind: "webtile",
		uri: tile,
		href: appmosphereHref(tile),
	};

	const name = webtileName(tile);

	if (name) target.name = name;

	return target;
};

export const linkTargetFor = (
	uri: string,
	context: LinkTargetContext,
): RichTextLinkTarget | undefined => {
	const pack = packLinkTarget(uri);

	if (pack) return packTarget(pack, context, uri);

	const tile = context.webtiles ? webtileLinkOf(uri) : undefined;

	if (tile) return webtileTarget(tile);

	if (isAtUri(uri)) {
		const record = atUriRecord(uri, context);

		if (record) {
			return recordTarget(
				record,
				`${clientOrigin()}${recordPath(record)}`,
				context,
				uri,
			);
		}

		const href = recordExplorerHref(uri);

		return href ? { kind: "external", href } : undefined;
	}

	const record = routeRecord(uri);

	if (!record) {
		return routeFromLink(uri) ? { kind: "internal", href: uri } : undefined;
	}

	const target = recordTarget(record, uri, context);

	if (target.kind !== "thread") return target;

	return target.space
		? { ...target, href: uri }
		: withUri(
				{ kind: "thread", channel: target.channel, thread: target.thread },
				target.uri,
			);
};
