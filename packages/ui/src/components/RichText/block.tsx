import {
	type ColibriRichTextFacet,
	isSingleLineGap,
} from "@colibri-social/lib";
import type { JSX } from "solid-js";
import { CodeBlock } from "./CodeBlock";
import type { RichTextResolvers } from "./context";
import {
	decoder,
	field,
	GAP_BYTES,
	isBlockFeature,
	isQuoteFacet,
	kindOf,
	listFeatureOf,
	stringField,
	withoutQuote,
} from "./facet-utils";
import { renderList } from "./list";

const HEADING_CLASS: Record<number, string> = {
	1: "my-1 block text-xl leading-7 font-bold",
	2: "my-1 block text-lg leading-6 font-bold",
	3: "my-1 block text-base font-bold",
};

export const renderBlockRange = (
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
