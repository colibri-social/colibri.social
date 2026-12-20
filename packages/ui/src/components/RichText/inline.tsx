import type { ColibriRichTextFacet } from "@colibri-social/lib";
import { createSignal, type JSX } from "solid-js";
import { buildFeatureKey } from "../../utils/rich-text/normalize-facets";
import { ChannelChip } from "./ChannelChip";
import type { RichTextResolvers } from "./context";
import { withEmojiLines } from "./emoji-lines";
import {
	customEmojiImage,
	customEmojiSkeleton,
	customEmojiText,
	foreignEmoji,
	PLAIN_EMOJI_KINDS,
} from "./emoji-render";
import {
	decoder,
	type Feature,
	field,
	isBlockFeature,
	kindOf,
	stringField,
} from "./facet-utils";
import {
	BridgedMentionFacet,
	MentionFacet,
	RoleFacet,
	Spoiler,
	type SpoilerReveal,
	Timestamp,
} from "./facets";
import { LinkFacet } from "./LinkFacet";

const ANCHOR_KINDS = ["channel", "mention", "bridgedMention", "role", "time"];

const WRAP_RANK: Record<string, number> = { link: 1, spoiler: 2 };

const wrapRank = (kind: string) => {
	return WRAP_RANK[kind] ?? 0;
};

const wrapMark = (
	feature: Feature,
	segment: string,
	inner: JSX.Element,
	ctx: RichTextResolvers,
	spoiler?: SpoilerReveal,
): JSX.Element => {
	switch (kindOf(feature)) {
		case "bold":
			return (
				<strong data-facet-type="bold" class="font-bold">
					{inner}
				</strong>
			);
		case "italic":
			return (
				<em data-facet-type="italic" class="italic">
					{inner}
				</em>
			);
		case "underline":
			return (
				<u data-facet-type="underline" class="underline">
					{inner}
				</u>
			);
		case "strikethrough":
			return (
				<s data-facet-type="strikethrough" class="line-through">
					{inner}
				</s>
			);
		case "code":
			return (
				<code
					data-facet-type="code"
					class="rounded-[4px] bg-secondary px-1 py-px font-mono text-[0.875em] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
				>
					{inner}
				</code>
			);
		case "spoiler":
			return <Spoiler state={spoiler}>{inner}</Spoiler>;
		case "link": {
			const uri = stringField(feature, "uri");

			if (!uri) return inner;

			return (
				<LinkFacet uri={uri} label={segment} ctx={ctx}>
					{inner}
				</LinkFacet>
			);
		}
		default:
			return inner;
	}
};

const renderAnchor = (
	feature: Feature,
	segment: string,
	ctx: RichTextResolvers,
): JSX.Element => {
	switch (kindOf(feature)) {
		case "channel":
			return (
				<ChannelChip
					channel={stringField(feature, "channel")}
					text={segment}
					ctx={ctx}
				/>
			);
		case "mention":
			return (
				<MentionFacet
					did={stringField(feature, "did")}
					text={segment}
					ctx={ctx}
				/>
			);
		case "bridgedMention":
			return (
				<BridgedMentionFacet
					platform={stringField(feature, "platform")}
					registration={stringField(feature, "registration")}
					remoteId={stringField(feature, "remoteId")}
					text={segment}
					ctx={ctx}
				/>
			);
		case "role":
			return (
				<RoleFacet
					rkey={stringField(feature, "role")}
					text={segment}
					ctx={ctx}
				/>
			);
		default:
			return (
				<Timestamp
					datetime={stringField(feature, "datetime")}
					style={field(feature, "style")}
					fallback={segment}
				/>
			);
	}
};

export const renderInlineRange = (
	bytes: Uint8Array,
	rangeStart: number,
	rangeEnd: number,
	facets: Array<ColibriRichTextFacet>,
	ctx: RichTextResolvers,
	spoilers: Map<string, SpoilerReveal>,
): Array<JSX.Element> => {
	const boundaries = new Set<number>([rangeStart, rangeEnd]);

	for (const facet of facets) {
		const { byteStart, byteEnd } = facet.index;

		if (byteStart > rangeStart && byteStart < rangeEnd) {
			boundaries.add(byteStart);
		}

		if (byteEnd > rangeStart && byteEnd < rangeEnd) boundaries.add(byteEnd);
	}

	const sorted = [...boundaries].sort((a, b) => a - b);
	const result: Array<JSX.Element> = [];

	const spoilerFor = (start: number, end: number) => {
		const facet = facets.find(
			(candidate) =>
				candidate.index.byteStart <= start &&
				candidate.index.byteEnd >= end &&
				candidate.features.some((feature) => kindOf(feature) === "spoiler"),
		);

		if (!facet) return undefined;

		const key = `${facet.index.byteStart}:${facet.index.byteEnd}`;
		const existing = spoilers.get(key);

		if (existing) return existing;

		const [revealed, setRevealed] = createSignal(false);
		const state = { revealed, reveal: () => setRevealed(true) };

		spoilers.set(key, state);

		return state;
	};

	const emojiText = (start: number, end: number, segment: string) => {
		const bounds = {
			startsLine: start === 0 || bytes[start - 1] === 0x0a,
			endsText: end === bytes.length,
		};

		return withEmojiLines(segment, bounds, (text) =>
			customEmojiText(text, ctx),
		);
	};

	for (let index = 0; index < sorted.length - 1; index++) {
		const start = sorted[index];
		const end = sorted[index + 1];

		if (start === end) continue;

		const segment = decoder.decode(bytes.subarray(start, end));
		const features: Feature[] = [];
		const seen = new Set<string>();

		for (const facet of facets) {
			if (facet.index.byteStart > start || facet.index.byteEnd < end) continue;

			for (const feature of facet.features) {
				if (isBlockFeature(feature)) continue;

				const key = buildFeatureKey(feature);

				if (seen.has(key)) continue;

				seen.add(key);
				features.push(feature);
			}
		}

		const anchor = ANCHOR_KINDS.map((kind) =>
			features.find((feature) => kindOf(feature) === kind),
		).find(Boolean);

		const spoiler = features.find((feature) => kindOf(feature) === "spoiler");

		if (anchor) {
			const chip = renderAnchor(anchor, segment, ctx);

			result.push(
				spoiler
					? wrapMark(spoiler, segment, chip, ctx, spoilerFor(start, end))
					: chip,
			);

			continue;
		}

		const plain = features.some((feature) =>
			PLAIN_EMOJI_KINDS.has(kindOf(feature)),
		);

		const foreign = plain ? undefined : foreignEmoji(features, ctx);

		let element: JSX.Element = foreign
			? foreign.pending
				? customEmojiSkeleton(segment)
				: customEmojiImage(foreign, ctx)
			: plain
				? segment
				: features.length > 0
					? customEmojiText(segment, ctx)
					: emojiText(start, end, segment);

		const ordered = [...features].sort(
			(a, b) => wrapRank(kindOf(a)) - wrapRank(kindOf(b)),
		);

		const state = spoiler ? spoilerFor(start, end) : undefined;

		for (const feature of ordered) {
			element = wrapMark(feature, segment, element, ctx, state);
		}

		result.push(element);
	}

	return result;
};
