import {
	type DateFormatChoice,
	formatNumericDateTime,
} from "@colibri-social/lib";
import {
	type AttachmentView,
	EMBEDS_SUPPRESSED_LABEL,
	type EmbedAuthor,
	type EmbedMedia,
	type EmbedRichBlock,
	type GifView,
	type LinkEmbed,
	type MessageView,
} from "@colibri-social/sdk";
import type {
	AudioAttachmentProps,
	FileAttachmentProps,
	LinkEmbedImageStyle,
	LinkEmbedProps,
	MediaItem,
	RichTextBlock,
	SocialPostAuthor,
	SocialPostEmbedProps,
} from "@colibri-social/ui";
import { mediaUrl } from "../remote/media-origin";
import { formatAge } from "./time";

export type SplitAttachments = {
	media: MediaItem[];
	audio: AudioAttachmentProps[];
	files: FileAttachmentProps[];
};

const fileName = (attachment: AttachmentView) => {
	if (attachment.name) return attachment.name;

	try {
		const path = new URL(attachment.url).pathname;

		return decodeURIComponent(path.split("/").pop() || "file");
	} catch {
		return "file";
	}
};

export const mediaKindOf = (
	mimeType: string,
): MediaItem["kind"] | undefined => {
	const type = mimeType.toLowerCase();

	if (type === "image/gif") return "gif";
	if (type.startsWith("image/")) return "image";
	if (type.startsWith("video/")) return "video";

	return undefined;
};

export const splitAttachments = (
	attachments: readonly AttachmentView[] = [],
	progress: readonly (number | undefined)[] = [],
): SplitAttachments => {
	const result: SplitAttachments = { media: [], audio: [], files: [] };

	for (const [index, attachment] of attachments.entries()) {
		const uploading = progress[index];
		const name = fileName(attachment);
		const kind = mediaKindOf(attachment.mimeType);
		const spoiler = attachment.spoiler === true ? { spoiler: true } : {};

		if (kind) {
			result.media.push({
				src: mediaUrl(attachment.url),
				...(attachment.previewUrl
					? { previewSrc: mediaUrl(attachment.previewUrl) }
					: {}),
				width: attachment.width,
				height: attachment.height,
				name,
				alt: attachment.alt,
				kind,
				mimeType: attachment.mimeType,
				downloadHref: mediaUrl(attachment.url),
				progress: uploading,
				...(kind === "gif" ? { gif: gifOfAttachment(attachment) } : {}),
				...spoiler,
			});

			continue;
		}

		if (attachment.mimeType.toLowerCase().startsWith("audio/")) {
			result.audio.push({
				name,
				size: attachment.size ?? 0,
				src: mediaUrl(attachment.url),
				href: mediaUrl(attachment.url),
				progress: uploading,
				...spoiler,
			});

			continue;
		}

		result.files.push({
			name,
			size: attachment.size ?? 0,
			mimeType: attachment.mimeType,
			href: mediaUrl(attachment.url),
			progress: uploading,
			...spoiler,
		});
	}

	return result;
};

export type EmbedSuppression = {
	all: boolean;
	author: readonly string[];
	moderator: readonly string[];
};

type SuppressionSource = Pick<MessageView, "suppressedEmbeds" | "labels">;

export const embedSuppression = (
	message: Partial<SuppressionSource> | undefined,
): EmbedSuppression => {
	const author = [...(message?.suppressedEmbeds ?? [])];
	const authorSet = new Set<string>(author);
	const moderator = new Set<string>();
	let all = false;

	for (const label of message?.labels ?? []) {
		if (label.val !== EMBEDS_SUPPRESSED_LABEL) continue;

		if (!label.scope?.length) {
			all = true;

			continue;
		}

		for (const uri of label.scope) {
			if (!authorSet.has(uri)) moderator.add(uri);
		}
	}

	return { all, author, moderator: [...moderator] };
};

export const isEmbedSuppressed = (
	suppression: EmbedSuppression,
	uri: string,
) => {
	return (
		suppression.all ||
		suppression.author.includes(uri) ||
		suppression.moderator.includes(uri)
	);
};

export const visibleEmbeds = (
	embeds: readonly LinkEmbed[] | undefined,
	suppression: EmbedSuppression,
) => {
	if (!embeds?.length) return [];

	return embeds.filter((embed) => !isEmbedSuppressed(suppression, embed.uri));
};

export const embedHost = (uri: string) => {
	try {
		return new URL(uri).host;
	} catch {
		return uri;
	}
};

const gifOfAttachment = (attachment: AttachmentView): GifView => {
	return {
		id: attachment.url,
		url: attachment.url,
		previewUrl: attachment.url,
		width: attachment.width ?? 0,
		height: attachment.height ?? 0,
		title: attachment.name?.replace(/\.gif$/i, ""),
	};
};

export const gifOfAttachments = (
	attachments: readonly AttachmentView[] | undefined,
): GifView | undefined => {
	const media = attachments ?? [];

	if (media.length !== 1) return undefined;

	const attachment = media[0];

	if (!attachment || mediaKindOf(attachment.mimeType) !== "gif") {
		return undefined;
	}

	return gifOfAttachment(attachment);
};

const GIF_HOSTS = ["tenor.com", "giphy.com", "klipy.com"];
const ANIMATED_IMAGE_PATH = /\.(gif|webp)$/i;
const STILL_IMAGE_PATH = /\.(png|jpe?g|avif)$/i;
const AVIF_PATH = /\.avif$/i;
const VIDEO_PATH = /\.(mp4|m4v|webm)$/i;

const parseUrl = (uri: string) => {
	try {
		return new URL(uri);
	} catch {
		return undefined;
	}
};

const isGifHost = (host: string) => {
	return GIF_HOSTS.some(
		(gifHost) => host === gifHost || host.endsWith(`.${gifHost}`),
	);
};

export const isGifSiteUrl = (uri: string) => {
	const url = parseUrl(uri);

	return !!url && isGifHost(url.hostname);
};

const directImageOf = (embed: LinkEmbed) => {
	const only = embed.media?.length === 1 ? embed.media[0] : undefined;

	return only?.mimeType?.toLowerCase().startsWith("image/") ? only : undefined;
};

const inlineMediaBase = (embed: LinkEmbed): MediaItem | undefined => {
	const url = parseUrl(embed.uri);

	if (!url) return undefined;

	const alt = embed.image?.alt ?? embed.title;

	if (isGifHost(url.hostname) && embed.image) {
		return {
			src: embed.image.url,
			kind: "gif",
			width: embed.image.width ?? embed.video?.width,
			height: embed.image.height ?? embed.video?.height,
			alt,
		};
	}

	if (embed.image && ANIMATED_IMAGE_PATH.test(url.pathname)) {
		return {
			src: embed.image.url,
			kind: "gif",
			width: embed.image.width,
			height: embed.image.height,
		};
	}

	const direct = directImageOf(embed);

	if (direct) {
		return {
			src: direct.url,
			kind: direct.mimeType?.toLowerCase() === "image/gif" ? "gif" : "image",
			mimeType: direct.mimeType,
			width: direct.width,
			height: direct.height,
		};
	}

	if (embed.image && STILL_IMAGE_PATH.test(url.pathname)) {
		return {
			src: embed.image.url,
			kind: "image",
			...(AVIF_PATH.test(url.pathname) ? { mimeType: "image/avif" } : {}),
			width: embed.image.width,
			height: embed.image.height,
		};
	}

	if (embed.video && VIDEO_PATH.test(url.pathname)) {
		return {
			src: embed.video.url,
			kind: "video",
			width: embed.video.width,
			height: embed.video.height,
		};
	}

	return undefined;
};

const videoGifOfEmbed = (embed: LinkEmbed): GifView | undefined => {
	const only = embed.media?.length === 1 ? embed.media[0] : undefined;

	if (only?.kind !== "gifv") return undefined;

	return {
		id: embed.uri,
		url: embed.uri,
		previewUrl: only.previewUrl ?? embed.image?.url ?? only.url,
		videoUrl: only.url,
		mimeType: only.mimeType ?? "video/mp4",
		width: only.width ?? 0,
		height: only.height ?? 0,
		title: embed.title,
	};
};

export const gifOfEmbed = (embed: LinkEmbed): GifView | undefined => {
	const media = inlineMediaBase(embed);

	if (media?.kind !== "gif") return videoGifOfEmbed(embed);

	return {
		id: embed.uri,
		url: embed.uri,
		previewUrl: embed.image?.url ?? embed.uri,
		width: media.width ?? 0,
		height: media.height ?? 0,
		title: embed.title,
	};
};

export const inlineMediaOf = (embed: LinkEmbed): MediaItem | undefined => {
	const media = inlineMediaBase(embed);

	if (media?.kind !== "gif") return media;

	const gif = gifOfEmbed(embed);

	return gif ? { ...media, gif } : media;
};

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

const accentOf = (embed: LinkEmbed) => {
	return embed.themeColor && HEX_COLOR.test(embed.themeColor)
		? embed.themeColor
		: undefined;
};

const IMAGE_STYLES: Record<string, LinkEmbedImageStyle> = {
	summary: "thumbnail",
	largeImage: "large",
	player: "large",
};

const gifOfEmbedMedia = (media: EmbedMedia, owner?: string): GifView => {
	const url = (owner ?? media.url) as GifView["url"];
	const videoUrl = media.url as GifView["url"];

	return {
		id: url,
		url,
		previewUrl: (media.previewUrl ?? media.url) as GifView["url"],
		videoUrl,
		mimeType: media.mimeType ?? "video/mp4",
		width: media.width ?? 0,
		height: media.height ?? 0,
		title: media.alt,
	};
};

const embedMediaItem = (
	media: EmbedMedia,
	owner?: string,
): MediaItem | undefined => {
	const sized = {
		width: media.width,
		height: media.height,
		alt: media.alt,
	};

	if (media.kind === "image") {
		return { src: media.url, kind: "image", ...sized };
	}

	if (media.kind === "video" || media.kind === "gifv") {
		return {
			src: media.url,
			kind: media.kind === "gifv" ? "gif" : "video",
			mimeType: media.mimeType ?? "video/mp4",
			poster: media.previewUrl,
			...sized,
			...(media.kind === "gifv" ? { gif: gifOfEmbedMedia(media, owner) } : {}),
		};
	}

	return undefined;
};

const mediaItems = (
	media: readonly EmbedMedia[] | undefined,
	owner?: string,
): MediaItem[] => {
	const list = media ?? [];
	const single = list.length === 1 ? owner : undefined;

	return list
		.map((item) => embedMediaItem(item, single))
		.filter((item): item is MediaItem => item !== undefined);
};

export const lightboxMediaOf = (items: readonly MediaItem[]): MediaItem[] => {
	return items.map((item) =>
		item.kind === "gif" && item.mimeType?.startsWith("video/")
			? { ...item, kind: "video" }
			: item,
	);
};

const playerMedia = (embed: LinkEmbed): MediaItem[] => {
	if (!embed.video) return [];

	return [
		{
			src: embed.video.url,
			kind: "video",
			mimeType: embed.video.mimeType,
			width: embed.video.width ?? embed.image?.width,
			height: embed.video.height ?? embed.image?.height,
			poster: embed.image?.url,
			alt: embed.image?.alt ?? embed.title,
		},
	];
};

export const linkEmbedMedia = (embed: LinkEmbed): MediaItem[] => {
	const gallery = mediaItems(embed.media, embed.uri);

	return gallery.length > 0 ? gallery : playerMedia(embed);
};

export const toLinkEmbedProps = (embed: LinkEmbed): LinkEmbedProps => {
	const media = linkEmbedMedia(embed);

	return {
		url: embed.uri,
		siteName: embed.siteName,
		title: embed.title,
		description: embed.description,
		accent: accentOf(embed),
		imageStyle: embed.layout ? IMAGE_STYLES[embed.layout] : undefined,
		provider: embed.provider
			? {
					name: embed.provider.name,
					url: embed.provider.url,
					iconSrc: embed.provider.icon,
				}
			: undefined,
		author: embed.author
			? {
					name: embed.author.name,
					url: embed.author.url,
					avatarSrc: embed.author.avatar,
				}
			: undefined,
		media: media.length > 0 ? media : undefined,
		image: embed.image
			? {
					src: embed.image.url,
					width: embed.image.width,
					height: embed.image.height,
				}
			: undefined,
	};
};

const richBlocks = (blocks: readonly EmbedRichBlock[]): RichTextBlock[] => {
	return blocks.map((block) => ({
		kind: block.kind === "quote" ? "quote" : "paragraph",
		spans: block.spans.map((span) => ({
			text: span.text,
			bold: span.bold,
			italic: span.italic,
			href: span.href,
		})),
	}));
};

const postAuthor = (author: EmbedAuthor): SocialPostAuthor => {
	return {
		name: author.name,
		handle: author.handle,
		url: author.url,
		avatarSrc: author.avatar,
	};
};

const formatPublished = (
	value: string,
	locale: string | undefined,
	dateFormat: DateFormatChoice,
) => {
	const date = new Date(value);

	if (Number.isNaN(date.getTime())) return undefined;

	try {
		return formatNumericDateTime(date, locale, dateFormat);
	} catch {
		return date.toLocaleString();
	}
};

export const toSocialPostProps = (
	embed: LinkEmbed,
	options: {
		locale?: string;
		now?: Date;
		dateFormat?: DateFormatChoice;
	} = {},
): SocialPostEmbedProps | undefined => {
	const post = embed.post;
	const author = embed.author;

	if (!post || !author) return undefined;

	const quote = post.quote;
	const footerLabel = embed.provider?.name ?? embed.siteName;

	return {
		url: embed.uri,
		accent: accentOf(embed),
		author: postAuthor(author),
		body: richBlocks(post.body),
		translatedFrom: post.translatedFrom,
		sensitive: post.sensitive,
		contentWarning: post.contentWarning,
		stats: post.stats,
		media: mediaItems(embed.media, embed.uri),
		quote: quote
			? {
					url: quote.uri,
					author: postAuthor(quote.author),
					body: richBlocks(quote.body),
					media: mediaItems(quote.media, quote.uri),
					time: quote.publishedAt
						? formatAge(quote.publishedAt, options.now)
						: undefined,
					translatedFrom: quote.translatedFrom,
				}
			: undefined,
		footer: footerLabel
			? {
					label: footerLabel,
					url: embed.provider?.url,
					iconSrc: embed.provider?.icon,
					time: embed.publishedAt
						? formatPublished(
								embed.publishedAt,
								options.locale,
								options.dateFormat ?? "auto",
							)
						: undefined,
				}
			: undefined,
	};
};
