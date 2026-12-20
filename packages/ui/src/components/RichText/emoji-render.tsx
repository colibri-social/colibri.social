import { createSignal, type JSX, Show, splitProps } from "solid-js";
import { cx } from "../../utils/cx";
import { splitEmojiSegments } from "../../utils/emoji";
import { shortestNameForSlug, slugForEmoji } from "../../utils/emoji-data";
import { createImageRetry } from "../Emoji/Emoji";
import {
	createSyncedAnimation,
	SyncedAnimationCanvas,
} from "../Emoji/SyncedAnimation";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import type {
	RichTextCustomEmoji,
	RichTextForeignFeature,
	RichTextResolvers,
	TextWithFacets,
} from "./context";
import { decoder, encoder, type Feature, kindOf } from "./facet-utils";

type CustomEmojiAttributes = {
	title?: string;
	[attribute: `data-${string}`]: string | undefined;
};

const SKIN_TONE = /[\u{1F3FB}-\u{1F3FF}]/gu;

const emojiSlug = (emoji: string) => {
	return slugForEmoji(emoji) ?? slugForEmoji(emoji.replace(SKIN_TONE, ""));
};

export const emojiShortcode = (slug: string) => {
	return shortestNameForSlug(slug);
};

export const PLAIN_EMOJI_KINDS = new Set(["code", "link"]);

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
							class={cx(local.class ?? GLYPH_SIZE, "object-contain")}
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

export const customEmojiImage = (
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

export const foreignEmoji = (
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

export const customEmojiText = (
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
