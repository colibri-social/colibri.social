import {
	type ColibriRichTextFacet,
	indentWidthAt,
	isSingleLineGap,
	normalizeWhitespace,
	resolveListDepths,
} from "@colibri-social/lib";
import { createSignal, type JSX, Show, splitProps } from "solid-js";
import { cx } from "../../utils/cx";
import { splitEmojiSegments } from "../../utils/emoji";
import { shortestNameForSlug, slugForEmoji } from "../../utils/emoji-data";
import {
	buildFeatureKey,
	normalizeFacets,
} from "../../utils/rich-text/normalize-facets";
import { createImageRetry } from "../Emoji/Emoji";
import {
	createSyncedAnimation,
	SyncedAnimationCanvas,
} from "../Emoji/SyncedAnimation";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import { ChannelChip } from "./ChannelChip";
import { CodeBlock } from "./CodeBlock";
import type {
	RichTextCustomEmoji,
	RichTextForeignFeature,
	RichTextResolvers,
	TextWithFacets,
} from "./context";
import {
	BridgedMentionFacet,
	MentionFacet,
	RoleFacet,
	Spoiler,
	type SpoilerReveal,
	Timestamp,
} from "./facets";
import { LinkFacet } from "./LinkFacet";

type Feature = ColibriRichTextFacet["features"][number];

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/gu;

const emojiSlug = (emoji: string) => {
	return slugForEmoji(emoji) ?? slugForEmoji(emoji.replace(SKIN_TONE, ""));
};

export const emojiShortcode = (slug: string) => {
	return shortestNameForSlug(slug);
};

const PLAIN_EMOJI_KINDS = new Set(["code", "link"]);

const CUSTOM_EMOJI_KIND = "customEmoji";

const CUSTOM_EMOJI_PATTERN = /:([a-z0-9_]{2,32}):/g;
const CUSTOM_EMOJI_GLYPH = "\u{1F642}";

export const withCustomEmojiAsGlyphs = (
	text: string,
	resolve: RichTextResolvers["customEmoji"],
) => {
	return resolve && text.includes(":")
		? text.replace(CUSTOM_EMOJI_PATTERN, (token, name: string) =>
				resolve(name) ? CUSTOM_EMOJI_GLYPH : token,
			)
		: text;
};

export const emojiFacetText = (
	value: TextWithFacets,
	ctx: RichTextResolvers,
): string | undefined => {
	const text = value.text ?? "";
	const facets = value.facets ?? [];

	if (facets.length === 0) return text;

	const resolve = ctx.customEmojiFeature;

	if (!resolve) return undefined;

	const bytes = encoder.encode(text);
	const ranges: { start: number; end: number }[] = [];

	for (const facet of facets) {
		const emoji = facet.features.every((feature) => {
			if (kindOf(feature) !== CUSTOM_EMOJI_KIND) return false;

			const resolved = resolve(feature as RichTextForeignFeature);

			return !!resolved?.src || !!resolved?.pending;
		});

		if (!emoji || facet.features.length === 0) return undefined;

		ranges.push({ start: facet.index.byteStart, end: facet.index.byteEnd });
	}

	ranges.sort((a, b) => a.start - b.start);

	let out = "";
	let last = 0;

	for (const range of ranges) {
		if (range.start < last) return undefined;

		out += decoder.decode(bytes.subarray(last, range.start));
		out += CUSTOM_EMOJI_GLYPH;
		last = range.end;
	}

	return out + decoder.decode(bytes.subarray(last));
};

type CustomEmojiAttributes = {
	title?: string;
	[attribute: `data-${string}`]: string | undefined;
};

const GLYPH_SIZE = "size-[1.375em] object-contain align-text-bottom";

export const CustomEmojiGlyph = (
	props: { emoji: RichTextCustomEmoji; class?: string } & CustomEmojiAttributes,
) => {
	const [local, attributes] = splitProps(props, ["emoji", "class"]);
	const [loaded, setLoaded] = createSignal(false);
	const image = createImageRetry(() => local.emoji.src);
	const synced = createSyncedAnimation(image.src);

	const alt = () => {
		return local.emoji.alt ?? `:${local.emoji.name}:`;
	};

	return (
		<Show
			when={image.src()}
			fallback={
				<span
					{...attributes}
					data-custom-emoji={local.emoji.name}
					data-custom-emoji-failed=""
					class="text-[0.85em] font-semibold text-muted-foreground"
				>
					{alt()}
				</span>
			}
		>
			{(src) => (
				<Show
					when={synced()}
					fallback={
						<img
							{...attributes}
							data-custom-emoji={local.emoji.name}
							data-skeleton={loaded() ? undefined : ""}
							src={src()}
							alt={alt()}
							draggable={false}
							onLoad={() => setLoaded(true)}
							onError={() => {
								setLoaded(false);
								image.fail();
							}}
							class={cx(
								local.class ?? GLYPH_SIZE,
								loaded() ? "emoji-shadow" : "rounded-[4px]",
							)}
							style={{ display: "inline-block" }}
						/>
					}
				>
					{(animation) => (
						<SyncedAnimationCanvas
							{...attributes}
							animation={animation()}
							role="img"
							aria-label={alt()}
							data-custom-emoji={local.emoji.name}
							data-custom-emoji-synced={animation().decoder}
							class={cx(
								local.class ?? GLYPH_SIZE,
								"emoji-shadow object-contain",
							)}
							style={{ display: "inline-block" }}
						/>
					)}
				</Show>
			)}
		</Show>
	);
};

export const customEmojiSkeleton = (
	label: string,
	size = "size-[1.375em] align-text-bottom",
	attributes: CustomEmojiAttributes = {},
): JSX.Element => {
	return (
		<span
			{...attributes}
			role="img"
			aria-label={label}
			data-custom-emoji-pending=""
			data-skeleton=""
			class={cx("rounded-[4px]", size)}
			style={{ display: "inline-block" }}
		/>
	);
};

const customEmojiImage = (
	emoji: RichTextCustomEmoji,
	ctx: RichTextResolvers,
): JSX.Element => {
	const label = `:${emoji.name}:`;

	if (!ctx.onCustomEmojiOpen) {
		return (
			<Tooltip>
				<TooltipTrigger as="span" data-custom-emoji-tooltip="">
					<CustomEmojiGlyph emoji={emoji} />
				</TooltipTrigger>
				<TooltipContent>{label}</TooltipContent>
			</Tooltip>
		);
	}

	return (
		<Tooltip>
			<TooltipTrigger
				as="span"
				role="button"
				tabIndex={0}
				data-custom-emoji-button=""
				data-custom-emoji-id={emoji.id}
				data-custom-emoji-name={emoji.name}
				data-custom-emoji-src={emoji.src}
				data-custom-emoji-alt={emoji.alt}
				aria-label={label}
				class="cursor-pointer rounded-[4px] outline-none focus-ring"
			>
				<CustomEmojiGlyph emoji={emoji} />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
};

const foreignEmoji = (
	features: readonly Feature[],
	ctx: RichTextResolvers,
): RichTextCustomEmoji | undefined => {
	const resolve = ctx.customEmojiFeature;

	if (!resolve) return undefined;

	let pending: RichTextCustomEmoji | undefined;

	for (const feature of features) {
		if (kindOf(feature) !== CUSTOM_EMOJI_KIND) continue;

		const emoji = resolve(feature as RichTextForeignFeature);

		if (emoji?.src) return emoji;
		if (emoji?.pending) pending ??= emoji;
	}

	return pending;
};

const customEmojiText = (
	segment: string,
	ctx: RichTextResolvers,
): JSX.Element => {
	const resolve = ctx.customEmoji;

	if (!resolve || !segment.includes(":")) return unicodeEmojiText(segment, ctx);

	const result: JSX.Element[] = [];
	let last = 0;

	for (const match of segment.matchAll(CUSTOM_EMOJI_PATTERN)) {
		const emoji = resolve(match[1] ?? "");

		if (!emoji) continue;

		const index = match.index ?? 0;

		if (index > last) {
			result.push(unicodeEmojiText(segment.slice(last, index), ctx));
		}

		result.push(customEmojiImage(emoji, ctx));
		last = index + match[0].length;
	}

	if (result.length === 0) return unicodeEmojiText(segment, ctx);

	if (last < segment.length) {
		result.push(unicodeEmojiText(segment.slice(last), ctx));
	}

	return result;
};

const unicodeEmojiText = (
	segment: string,
	ctx: RichTextResolvers,
): JSX.Element => {
	if (ctx.emojiInfo === false) return segment;

	const parts = splitEmojiSegments(segment);

	if (!parts.some((part) => part.kind === "emoji")) return segment;

	return parts.map((part) => {
		if (part.kind === "text") return part.value;

		const slug = emojiSlug(part.value);

		if (!slug) return part.value;

		return (
			// biome-ignore lint/a11y/useSemanticElements: inline emoji stay selectable text inside the paragraph
			<span
				role="button"
				tabIndex={0}
				data-emoji-button=""
				data-emoji={part.value}
				data-slug={slug}
				aria-label={`:${emojiShortcode(slug)}:`}
				class="cursor-pointer rounded-[4px] outline-none focus-ring"
			>
				{part.value}
			</span>
		);
	});
};

const FACET = "social.colibri.beta.richtext.facet#";

const kindOf = (feature: Feature): string => {
	const type = feature.$type ?? "";

	return type.startsWith(FACET) ? type.slice(FACET.length) : "";
};

const field = (feature: Feature, key: string): unknown => {
	return (feature as Record<string, unknown>)[key];
};

const stringField = (feature: Feature, key: string): string => {
	const value = field(feature, key);

	return value === undefined || value === null ? "" : String(value);
};

const BLOCK_KINDS = new Set([
	"codeblock",
	"quote",
	"heading",
	"subtext",
	"list",
]);

const ANCHOR_KINDS = ["channel", "mention", "bridgedMention", "role", "time"];

const isBlockFeature = (feature: Feature) => {
	return BLOCK_KINDS.has(kindOf(feature));
};

const isQuoteFacet = (facet: ColibriRichTextFacet) => {
	return facet.features.some((feature) => kindOf(feature) === "quote");
};

const withoutQuote = (facet: ColibriRichTextFacet): ColibriRichTextFacet => {
	return {
		...facet,
		features: facet.features.filter((feature) => kindOf(feature) !== "quote"),
	};
};

const compareBlockFacets = (
	a: ColibriRichTextFacet,
	b: ColibriRichTextFacet,
): number => {
	if (a.index.byteStart !== b.index.byteStart) {
		return a.index.byteStart - b.index.byteStart;
	}

	if (a.index.byteEnd !== b.index.byteEnd) {
		return b.index.byteEnd - a.index.byteEnd;
	}

	return Number(isQuoteFacet(b)) - Number(isQuoteFacet(a));
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const snapToCharBoundary = (bytes: Uint8Array, index: number): number => {
	let next = Math.min(Math.max(index, 0), bytes.length);

	while (next < bytes.length && (bytes[next] & 0xc0) === 0x80) next++;

	return next;
};

const sanitizeFacets = (
	bytes: Uint8Array,
	facets: Array<ColibriRichTextFacet>,
): Array<ColibriRichTextFacet> => {
	return facets
		.filter(
			(facet) =>
				Number.isFinite(facet.index?.byteStart) &&
				Number.isFinite(facet.index?.byteEnd) &&
				Array.isArray(facet.features),
		)
		.map((facet) => ({
			...facet,
			index: {
				...facet.index,
				byteStart: snapToCharBoundary(bytes, facet.index.byteStart),
				byteEnd: snapToCharBoundary(bytes, facet.index.byteEnd),
			},
		}))
		.filter((facet) => facet.index.byteEnd > facet.index.byteStart);
};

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

const renderInlineRange = (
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
				: customEmojiText(segment, ctx);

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

const listFeatureOf = (facet: ColibriRichTextFacet) => {
	return facet.features.find((feature) => kindOf(feature) === "list");
};

const BULLET_CLASS = ["list-disc", "list-[circle]", "list-[square]"];
const MAX_LIST_DEPTH = 10;

type ListItem = { facet: ColibriRichTextFacet; children: Array<ListNode> };
type ListNode = { ordered: boolean; items: Array<ListItem> };
type ListLevel = { node: ListNode; lastItem?: ListItem };

const renderList = (
	items: Array<ColibriRichTextFacet>,
	byteAt: (index: number) => string | undefined,
	inline: (start: number, end: number) => Array<JSX.Element>,
): Array<JSX.Element> => {
	const depths = resolveListDepths(
		items.map((facet) => {
			const feature = listFeatureOf(facet);
			const indent = feature ? field(feature, "indent") : undefined;

			return {
				indent: indent === undefined ? undefined : Number(indent),
				indentWidth: indentWidthAt(byteAt, facet.index.byteStart),
			};
		}),
	);

	const roots: Array<ListNode> = [];
	const levels: Array<ListLevel> = [];

	const attach = (node: ListNode): boolean => {
		if (levels.length === 0) {
			roots.push(node);

			return true;
		}

		const host = levels[levels.length - 1].lastItem;

		if (!host) return false;

		host.children.push(node);

		return true;
	};

	for (const [index, facet] of items.entries()) {
		const feature = listFeatureOf(facet);
		const ordered = !!feature && !!field(feature, "ordered");
		const depth = Math.min(depths[index], MAX_LIST_DEPTH);

		while (levels.length > depth + 1) levels.pop();

		while (levels.length < depth + 1) {
			const node: ListNode = { ordered, items: [] };

			if (!attach(node)) break;

			levels.push({ node });
		}

		let level = levels[levels.length - 1];

		if (level.node.ordered !== ordered && level.node.items.length > 0) {
			levels.pop();

			const sibling: ListNode = { ordered, items: [] };

			if (attach(sibling)) {
				level = { node: sibling };
				levels.push(level);
			} else {
				levels.push(level);
			}
		}

		const item: ListItem = { facet, children: [] };

		level.node.items.push(item);
		level.lastItem = item;
	}

	const renderNode = (node: ListNode, depth: number): JSX.Element => {
		const children = node.items.map((item) => (
			<li>
				{inline(item.facet.index.byteStart, item.facet.index.byteEnd)}
				{item.children.map((child) => renderNode(child, depth + 1))}
			</li>
		));

		const spacing = depth === 0 ? "my-1 pl-1" : "my-0 pl-4";

		return node.ordered ? (
			<ol data-facet-type="list" class={`list-inside list-decimal ${spacing}`}>
				{children}
			</ol>
		) : (
			<ul
				data-facet-type="list"
				class={`list-inside ${BULLET_CLASS[depth % BULLET_CLASS.length]} ${spacing}`}
			>
				{children}
			</ul>
		);
	};

	return roots.map((root) => renderNode(root, 0));
};

const HEADING_CLASS: Record<number, string> = {
	1: "my-1 block text-xl leading-7 font-bold",
	2: "my-1 block text-lg leading-6 font-bold",
	3: "my-1 block text-base font-bold",
};

const GAP_BYTES = new Set([0x0a, 0x20, 0x09, 0x0d]);

const renderBlockRange = (
	bytes: Uint8Array,
	rangeStart: number,
	rangeEnd: number,
	blockFacets: Array<ColibriRichTextFacet>,
	inline: (start: number, end: number) => Array<JSX.Element>,
	ctx: RichTextResolvers,
): Array<JSX.Element> => {
	const result: Array<JSX.Element> = [];
	let cursor = rangeStart;
	let lastWasBlock = false;

	const byteAt = (index: number): string | undefined => {
		return index >= 0 && index < bytes.length
			? String.fromCharCode(bytes[index])
			: undefined;
	};

	const pushBlankLines = (breaks: number) => {
		for (let blank = 1; blank < breaks; blank++) {
			result.push(
				<span data-blank-line="" aria-hidden="true" class="block h-lh" />,
			);
		}
	};

	const emitInline = (start: number, end: number, beforeBlock = false) => {
		let from = start;
		let to = end;
		let trailingBreaks = 0;

		while (beforeBlock && to > start && GAP_BYTES.has(bytes[to - 1])) {
			if (bytes[to - 1] === 0x0a) trailingBreaks++;

			to--;
		}

		if (lastWasBlock && from < to) {
			let leadingBreaks = 0;
			let scan = from;

			while (scan < to && GAP_BYTES.has(bytes[scan])) {
				if (bytes[scan] === 0x0a) leadingBreaks++;

				scan++;
			}

			if (leadingBreaks > 0) {
				pushBlankLines(leadingBreaks);
				from = scan;
			}
		}

		if (from < to) result.push(...inline(from, to));

		pushBlankLines(trailingBreaks);
	};

	for (let index = 0; index < blockFacets.length; ) {
		const blockFacet = blockFacets[index];
		const byteStart = Math.max(blockFacet.index.byteStart, rangeStart, cursor);
		const byteEnd = Math.min(blockFacet.index.byteEnd, rangeEnd);

		if (byteEnd <= byteStart) {
			index++;

			continue;
		}

		if (byteStart > cursor) {
			emitInline(cursor, byteStart, true);
			lastWasBlock = false;
		}

		if (isQuoteFacet(blockFacet)) {
			const children: Array<ColibriRichTextFacet> = [];
			const inner = withoutQuote(blockFacet);

			if (inner.features.some(isBlockFeature)) children.push(inner);

			let next = index + 1;

			while (
				next < blockFacets.length &&
				blockFacets[next].index.byteStart < byteEnd
			) {
				children.push(blockFacets[next]);
				next++;
			}

			result.push(
				<blockquote
					data-facet-type="quote"
					class="my-1 block border-l-2 border-muted-foreground/40 pl-3 text-muted-foreground"
				>
					{renderBlockRange(bytes, byteStart, byteEnd, children, inline, ctx)}
				</blockquote>,
			);

			cursor = byteEnd;
			lastWasBlock = true;
			index = next;

			continue;
		}

		if (listFeatureOf(blockFacet)) {
			const items: Array<ColibriRichTextFacet> = [blockFacet];
			let previousEnd = byteEnd;
			let next = index + 1;

			while (next < blockFacets.length) {
				const candidate = blockFacets[next];

				if (!listFeatureOf(candidate)) break;
				if (candidate.index.byteEnd > rangeEnd) break;
				if (candidate.index.byteStart < previousEnd) break;

				if (!isSingleLineGap(byteAt, previousEnd, candidate.index.byteStart)) {
					break;
				}

				items.push(candidate);
				previousEnd = candidate.index.byteEnd;
				next++;
			}

			result.push(...renderList(items, byteAt, inline));
			cursor = previousEnd;
			lastWasBlock = true;
			index = next;

			continue;
		}

		const codeblock = blockFacet.features.find(
			(feature) => kindOf(feature) === "codeblock",
		);

		const heading = blockFacet.features.find(
			(feature) => kindOf(feature) === "heading",
		);

		const subtext = blockFacet.features.find(
			(feature) => kindOf(feature) === "subtext",
		);

		if (codeblock) {
			const lang = stringField(codeblock, "lang") || undefined;

			result.push(
				<CodeBlock
					lang={lang}
					code={decoder.decode(bytes.subarray(byteStart, byteEnd))}
					highlight={ctx.highlight}
				/>,
			);
		} else if (heading) {
			const level = Math.min(
				Math.max(Number(field(heading, "level")) || 1, 1),
				3,
			);

			const content = inline(byteStart, byteEnd);

			result.push(
				level === 1 ? (
					<h1 data-facet-type="heading" class={HEADING_CLASS[1]}>
						{content}
					</h1>
				) : level === 2 ? (
					<h2 data-facet-type="heading" class={HEADING_CLASS[2]}>
						{content}
					</h2>
				) : (
					<h3 data-facet-type="heading" class={HEADING_CLASS[3]}>
						{content}
					</h3>
				),
			);
		} else if (subtext) {
			result.push(
				<span
					data-facet-type="subtext"
					class="block text-sm leading-6 text-muted-foreground"
				>
					{inline(byteStart, byteEnd)}
				</span>,
			);
		} else {
			emitInline(byteStart, byteEnd);
		}

		cursor = byteEnd;
		lastWasBlock = true;
		index++;
	}

	if (cursor < rangeEnd) emitInline(cursor, rangeEnd);

	return result;
};

export const renderRichText = (
	input: TextWithFacets,
	ctx: RichTextResolvers,
): Array<JSX.Element> => {
	const normalized = normalizeWhitespace({
		text: input.text ?? "",
		facets: input.facets ?? [],
	});

	const bytes = encoder.encode(normalized.text);
	const facets = normalizeFacets(sanitizeFacets(bytes, normalized.facets));
	const spoilers = new Map<string, SpoilerReveal>();

	const inline = (start: number, end: number) => {
		return renderInlineRange(bytes, start, end, facets, ctx, spoilers);
	};

	const blockFacets = facets
		.filter((facet) => facet.features.some(isBlockFeature))
		.sort(compareBlockFacets);

	if (blockFacets.length === 0) return inline(0, bytes.length);

	return renderBlockRange(bytes, 0, bytes.length, blockFacets, inline, ctx);
};
