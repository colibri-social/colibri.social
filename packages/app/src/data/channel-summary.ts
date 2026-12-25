import type { social } from "@colibri-social/lexicons";
import type {
	Did,
	Facet,
	MessageView,
	ProfileView,
	SpaceRef,
} from "@colibri-social/sdk";
import type { PreviewSpoilerPart } from "@colibri-social/ui";
import { isGifSiteUrl } from "./adapters/attachments";
import {
	collapseWhitespace,
	isSpoilerFeature,
	linkUriOf,
} from "./adapters/facets";

type AttachmentKind = "image" | "gif" | "video" | "file";

export type ChannelSummary = {
	channel: SpaceRef;
	rkey: string;
	placement?: MessageView["placement"];
	author: Did;
	authorProfile?: ProfileView;
	text: string;
	facets?: Facet[];
	attachment?: AttachmentKind;
	createdAt: string;
};

const attachmentKind = (
	mimeType: string | undefined,
): AttachmentKind | undefined => {
	if (mimeType === undefined) return undefined;
	if (mimeType === "image/gif") return "gif";
	if (mimeType.startsWith("image/")) return "image";
	if (mimeType.startsWith("video/")) return "video";

	return "file";
};

const servedAttachmentKind = (
	kind: string | undefined,
): AttachmentKind | undefined => {
	return kind === "image" ||
		kind === "gif" ||
		kind === "video" ||
		kind === "file"
		? kind
		: undefined;
};

const fallbackText = (kind: AttachmentKind | undefined, count: number) => {
	if (kind === "image") {
		return count > 1 ? `Sent ${count} images` : "Sent an image";
	}

	if (kind === "gif") return count > 1 ? `Sent ${count} GIFs` : "Sent a GIF";

	if (kind === "video") {
		return count > 1 ? `Sent ${count} videos` : "Sent a video";
	}

	if (kind === "file") return count > 1 ? `Sent ${count} files` : "Sent a file";

	return "";
};

export type ServedChannelSummary =
	social.colibri.beta.channel.defs.ChannelSummary & {
		authorProfile?: ProfileView;
	};

type SummaryFields = {
	channel: string;
	rkey: string;
	author: string;
	authorProfile: ProfileView | undefined;
	text: string;
	facets: readonly Facet[] | undefined;
	attachment: AttachmentKind | undefined;
	attachmentCount: number;
	forward: boolean;
	createdAt: string;
};

const isGifText = (text: string) => {
	return /^\S+$/.test(text) && isGifSiteUrl(text);
};

const isProfile = (value: unknown): value is ProfileView => {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { did?: unknown }).did === "string" &&
		typeof (value as { handle?: unknown }).handle === "string"
	);
};

const summaryOf = (fields: SummaryFields): ChannelSummary => {
	const body = collapseWhitespace(fields.text, fields.facets);

	const authorProfile = isProfile(fields.authorProfile)
		? { authorProfile: fields.authorProfile }
		: {};

	if (isGifText(body.text)) {
		return {
			channel: fields.channel as SpaceRef,
			rkey: fields.rkey,
			author: fields.author as Did,
			...authorProfile,
			text: "Sent a GIF",
			attachment: "gif",
			createdAt: fields.createdAt,
		};
	}

	const text =
		body.text ||
		fallbackText(fields.attachment, fields.attachmentCount) ||
		(fields.forward ? "Forwarded a message" : "");

	const summary: ChannelSummary = {
		channel: fields.channel as SpaceRef,
		rkey: fields.rkey,
		author: fields.author as Did,
		...authorProfile,
		text,
		createdAt: fields.createdAt,
	};

	if (body.text && body.facets.length > 0) summary.facets = body.facets;
	if (fields.attachment) summary.attachment = fields.attachment;

	return summary;
};

export const summarizeMessage = (
	message: MessageView,
	channel: SpaceRef = message.channel,
): ChannelSummary => {
	const summary = summaryOf({
		channel,
		rkey: message.rkey,
		author: message.author.did,
		authorProfile: message.author.bridge ? message.author : undefined,
		text: message.text,
		facets: message.facets,
		attachment: attachmentKind(message.attachments[0]?.mimeType),
		attachmentCount: message.attachments.length,
		forward: !!message.forward,
		createdAt: message.createdAt,
	});

	return message.placement
		? { ...summary, placement: message.placement }
		: summary;
};

export const isWithheldFrom = (
	message: Pick<MessageView, "author" | "labels">,
	viewer: Did,
) => {
	return (
		message.author.did !== viewer &&
		message.labels.some((label) => label.val === "hidden")
	);
};

export type PendingSummarySource = {
	channel: SpaceRef;
	rkey: string;
	text: string;
	facets?: readonly Facet[];
	attachments?: readonly { mimeType: string }[];
	uploads?: readonly { file: File }[];
	createdAt: string;
};

export const summarizePending = (
	entry: PendingSummarySource,
	author: Did,
): ChannelSummary => {
	const mimeTypes = [
		...(entry.attachments ?? []).map((attachment) => attachment.mimeType),
		...(entry.uploads ?? []).map((upload) => upload.file.type),
	];

	return summaryOf({
		channel: entry.channel,
		rkey: entry.rkey,
		author,
		authorProfile: undefined,
		text: entry.text,
		facets: entry.facets,
		attachment: attachmentKind(mimeTypes[0]),
		attachmentCount: mimeTypes.length,
		forward: false,
		createdAt: entry.createdAt,
	});
};

export const summarizeChannel = (
	view: ServedChannelSummary,
): ChannelSummary => {
	return summaryOf({
		channel: view.channel,
		rkey: view.rkey,
		author: view.author,
		authorProfile: view.authorProfile,
		text: view.text,
		facets: view.facets,
		attachment: servedAttachmentKind(view.attachmentKind),
		attachmentCount: view.attachmentCount,
		forward: view.forward,
		createdAt: view.createdAt,
	});
};

export const newerSummary = (
	current: ChannelSummary | undefined,
	next: ChannelSummary,
) => {
	return (
		!current ||
		next.rkey === current.rkey ||
		next.createdAt >= current.createdAt
	);
};

export type SummaryPart<Emoji> = string | Emoji | PreviewSpoilerPart;

export const isSpoilerPart = (part: unknown): part is PreviewSpoilerPart => {
	return (
		typeof part === "object" &&
		part !== null &&
		"spoiler" in part &&
		typeof part.spoiler === "string"
	);
};

const bareLinkRewrite = (
	facet: Facet,
	label: string,
	rewriteUrl: ((uri: string) => string) | undefined,
) => {
	if (!rewriteUrl) return undefined;

	const uri = facet.features
		.map((feature) => linkUriOf(feature))
		.find((value) => value !== undefined);

	if (uri === undefined || label !== uri) return undefined;

	const rewritten = rewriteUrl(uri);

	return rewritten === uri ? undefined : rewritten;
};

export const summaryParts = <Emoji>(
	summary: Pick<ChannelSummary, "text" | "facets">,
	emojiFor: (feature: Facet["features"][number]) => Emoji | undefined,
	rewriteUrl?: (uri: string) => string,
): SummaryPart<Emoji>[] => {
	const bytes = new TextEncoder().encode(summary.text);
	const decoder = new TextDecoder();
	const parts: SummaryPart<Emoji>[] = [];
	let text = "";
	let cursor = 0;

	const sorted = [...(summary.facets ?? [])].sort(
		(a, b) => a.index.byteStart - b.index.byteStart,
	);

	const isSpoiler = (facet: Facet) => {
		return facet.features.some(isSpoilerFeature);
	};

	const spoilers = sorted.filter(isSpoiler);

	const insideSpoiler = (facet: Facet) => {
		return spoilers.some(
			(spoiler) =>
				spoiler !== facet &&
				spoiler.index.byteStart < facet.index.byteEnd &&
				facet.index.byteStart < spoiler.index.byteEnd,
		);
	};

	const flush = () => {
		if (text) parts.push(text);

		text = "";
	};

	for (const facet of sorted) {
		if (isSpoiler(facet)) {
			const start = Math.max(cursor, facet.index.byteStart);

			if (facet.index.byteEnd <= start) continue;
			if (start > cursor) text += decoder.decode(bytes.subarray(cursor, start));

			flush();

			const hidden = decoder.decode(bytes.subarray(start, facet.index.byteEnd));

			const previous = parts.at(-1);

			if (start === cursor && isSpoilerPart(previous)) {
				previous.spoiler += hidden;
			} else {
				parts.push({ spoiler: hidden });
			}

			cursor = facet.index.byteEnd;

			continue;
		}

		if (facet.index.byteStart < cursor) continue;
		if (insideSpoiler(facet)) continue;

		const emoji = facet.features
			.map((feature) => emojiFor(feature))
			.find((value) => value !== undefined);

		const label =
			emoji === undefined
				? decoder.decode(
						bytes.subarray(facet.index.byteStart, facet.index.byteEnd),
					)
				: "";

		const link =
			emoji === undefined
				? bareLinkRewrite(facet, label, rewriteUrl)
				: undefined;

		if (emoji === undefined && link === undefined) continue;

		if (facet.index.byteStart > cursor) {
			text += decoder.decode(bytes.subarray(cursor, facet.index.byteStart));
		}

		if (emoji === undefined) {
			text += link;
		} else {
			flush();
			parts.push(emoji);
		}

		cursor = facet.index.byteEnd;
	}

	if (cursor < bytes.length) text += decoder.decode(bytes.subarray(cursor));

	flush();

	return parts;
};
