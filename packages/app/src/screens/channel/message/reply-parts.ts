import type { Facet } from "@colibri-social/sdk";
import { collapseWhitespace } from "../../../data/adapters/facets";
import {
	isSpoilerPart,
	type SummaryPart,
	summaryParts,
} from "../../../data/channel-summary";

export type ReplyPartEmoji = { name: string; src: string; alt?: string };

export type ReplyPart = SummaryPart<ReplyPartEmoji>;

export type ReplyEmojiResolvers = {
	byFeature?: (
		feature: Facet["features"][number],
	) => ReplyPartEmoji | undefined;
	byName?: (name: string) => ReplyPartEmoji | undefined;
	rewriteUrl?: (uri: string) => string;
};

const SHORTCODE = /:([a-z0-9_]{2,32}):/g;

const shortcodeParts = (
	text: string,
	byName: ReplyEmojiResolvers["byName"],
): ReplyPart[] => {
	if (!byName || !text.includes(":")) return [text];

	const parts: ReplyPart[] = [];
	let cursor = 0;

	for (const match of text.matchAll(SHORTCODE)) {
		const emoji = byName(match[1] as string);

		if (!emoji) continue;
		if (match.index > cursor) parts.push(text.slice(cursor, match.index));

		parts.push(emoji);
		cursor = match.index + match[0].length;
	}

	if (cursor < text.length) parts.push(text.slice(cursor));

	return parts;
};

const partLength = (part: ReplyPart) => {
	if (typeof part === "string") return Array.from(part).length;
	if (isSpoilerPart(part)) return Array.from(part.spoiler).length;

	return 1;
};

const truncateParts = (parts: ReplyPart[], max: number): ReplyPart[] => {
	const kept: ReplyPart[] = [];
	let remaining = max;

	for (const part of parts) {
		if (remaining <= 0) break;

		if (isSpoilerPart(part)) {
			const chars = Array.from(part.spoiler);

			kept.push({ spoiler: chars.slice(0, remaining).join("") });
			remaining -= chars.length;

			continue;
		}

		if (typeof part !== "string") {
			kept.push(part);
			remaining -= 1;

			continue;
		}

		const chars = Array.from(part);

		kept.push(chars.slice(0, remaining).join(""));
		remaining -= chars.length;
	}

	const last = kept.at(-1);

	if (typeof last === "string") kept[kept.length - 1] = last.trimEnd();

	kept.push("...");

	return kept;
};

const hasOverflow = (parts: ReplyPart[], max: number) => {
	return parts.reduce((total, part) => total + partLength(part), 0) > max;
};

export const replyParts = (
	text: string,
	facets: readonly Facet[] | undefined,
	resolvers: ReplyEmojiResolvers,
	max = 140,
): ReplyPart[] => {
	const body = collapseWhitespace(text, facets ? [...facets] : []);

	if (!body.text) return [];

	const faceted = summaryParts<ReplyPartEmoji>(
		body,
		resolvers.byFeature ?? (() => undefined),
		resolvers.rewriteUrl,
	);

	const parts = faceted.flatMap((part) =>
		typeof part === "string" ? shortcodeParts(part, resolvers.byName) : [part],
	);

	return hasOverflow(parts, max) ? truncateParts(parts, max) : parts;
};
