import type { Nodes, Parent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmStrikethroughFromMarkdown } from "mdast-util-gfm-strikethrough";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import { AUTOLINK_SCHEME_REGEX, findAutolinks } from "./autolink.js";
import type { ColibriRichTextFacet } from "./facets.js";

type Feature = ColibriRichTextFacet["features"][number];

const FROM_MARKDOWN_OPTIONS = {
	extensions: [gfmStrikethrough({ singleTilde: false })],
	mdastExtensions: [gfmStrikethroughFromMarkdown()],
};

/**
 * An inline/block formatting span discovered in raw markdown source.
 */
export type MarkdownTokenKind =
	| "bold"
	| "italic"
	| "underline"
	| "strikethrough"
	| "code"
	| "codeblock"
	| "quote"
	| "link"
	| "heading"
	| "list"
	| "subtext"
	| "spoiler"
	| "escape";

export interface MarkdownToken {
	kind: MarkdownTokenKind;
	markers: Array<[number, number]>;
	content: [number, number];
	lang?: string;
	uri?: string;
	level?: number;
	ordered?: boolean;
	indent?: number;
	suppressEmbed?: boolean;
}

const FEATURE_TYPE: Partial<Record<MarkdownTokenKind, Feature["$type"]>> = {
	bold: "social.colibri.beta.richtext.facet#bold",
	italic: "social.colibri.beta.richtext.facet#italic",
	underline: "social.colibri.beta.richtext.facet#underline",
	strikethrough: "social.colibri.beta.richtext.facet#strikethrough",
	code: "social.colibri.beta.richtext.facet#code",
	codeblock: "social.colibri.beta.richtext.facet#codeblock",
	quote: "social.colibri.beta.richtext.facet#quote",
	link: "social.colibri.beta.richtext.facet#link",
	heading: "social.colibri.beta.richtext.facet#heading",
	list: "social.colibri.beta.richtext.facet#list",
	subtext: "social.colibri.beta.richtext.facet#subtext",
	spoiler: "social.colibri.beta.richtext.facet#spoiler",
};

const INLINE_MARKER: Partial<Record<MarkdownTokenKind, string>> = {
	bold: "**",
	italic: "*",
	underline: "__",
	strikethrough: "~~",
	code: "`",
	spoiler: "||",
};

const encoder = new TextEncoder();

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

export const LITERAL_SHORTCODE_FEATURE =
	"social.colibri.client#literalShortcode";

const ESCAPED_SHORTCODE = /^:[a-zA-Z0-9_+-]+:/;

const LITERAL_SEQUENCES = ["¯\\_(ツ)_/¯", "¯_(ツ)_/¯"].sort(
	(a, b) => b.length - a.length,
);

const LITERAL_PLACEHOLDER = "a";

const maskLiteralSequences = (source: string): string => {
	const ranges: Array<[number, number]> = [];

	for (const sequence of LITERAL_SEQUENCES) {
		let from = source.indexOf(sequence);

		while (from !== -1) {
			const end = from + sequence.length;

			const overlaps = ranges.some(
				([start, stop]) => from < stop && end > start,
			);

			if (!overlaps) ranges.push([from, end]);

			from = source.indexOf(sequence, from + 1);
		}
	}

	if (ranges.length === 0) return source;

	const chars = source.split("");

	for (const [start, end] of ranges) {
		for (let i = start; i < end; i++) {
			if (ASCII_PUNCTUATION.test(chars[i])) chars[i] = LITERAL_PLACEHOLDER;
		}
	}

	return chars.join("");
};

const isEscapedAt = (source: string, index: number): boolean => {
	let count = 0;

	for (let i = index - 1; i >= 0 && source[i] === "\\"; i--) count++;

	return count % 2 === 1;
};

const escapeTokens = (
	source: string,
	start: number,
	end: number,
): MarkdownToken[] => {
	const tokens: MarkdownToken[] = [];

	let i = start;

	while (i < end) {
		if (source[i] !== "\\") {
			i++;

			continue;
		}

		const next = source[i + 1];

		const escapesPunctuation =
			i + 1 < end && next !== undefined && ASCII_PUNCTUATION.test(next);

		const escapesUrl = AUTOLINK_SCHEME_REGEX.test(source.slice(i + 1, end));

		if (escapesPunctuation || escapesUrl) {
			tokens.push({
				kind: "escape",
				markers: [[i, i + 1]],
				content: [i + 1, i + 1],
			});
		}

		i += escapesPunctuation ? 2 : 1;
	}

	return tokens;
};

const MASKED_SUPPRESSED_DESTINATION = /^\]\(\s*</;

const offset = (node: {
	position?: { start: { offset?: number } };
}): number => {
	return node.position?.start.offset ?? 0;
};

const endOffset = (node: {
	position?: { end: { offset?: number } };
}): number => {
	return node.position?.end.offset ?? 0;
};

const wrapMarkers = (
	node: Parent,
): { markers: Array<[number, number]>; content: [number, number] } | null => {
	const kids = node.children;

	if (!kids.length) return null;

	const contentStart = offset(kids[0]);
	const contentEnd = endOffset(kids[kids.length - 1]);

	return {
		markers: [
			[offset(node), contentStart],
			[contentEnd, endOffset(node)],
		],
		content: [contentStart, contentEnd],
	};
};

const QUOTE_MARKER_MAX_INDENT = 3;
const FENCE_LINE = /^ {0,3}(?:`{3,}|~{3,})/;

interface QuoteScan {
	runs: Array<[number, number]>;
	markers: Array<[number, number]>;
}

/**
 * Finds runs of consecutive quote lines: up to three spaces, a `>`, then either
 * a space or the end of the line. Lines inside a fenced code block opened on an
 * unquoted line do not count.
 */
const scanQuoteLines = (source: string): QuoteScan => {
	const runs: Array<[number, number]> = [];
	const markers: Array<[number, number]> = [];

	let runStart = -1;
	let runEnd = -1;
	let fenceOpen = false;
	let fenceQuoted = false;
	let lineStart = 0;

	for (;;) {
		const nl = source.indexOf("\n", lineStart);
		const lineEnd = nl === -1 ? source.length : nl;

		let p = lineStart;

		while (
			p < lineEnd &&
			source[p] === " " &&
			p - lineStart < QUOTE_MARKER_MAX_INDENT
		) {
			p++;
		}

		let quoted = false;
		let markerEnd = lineStart;

		if (p < lineEnd && source[p] === ">") {
			const after = p + 1;

			const atLineEnd =
				after >= lineEnd || (source[after] === "\r" && after + 1 === lineEnd);

			if (source[after] === " " || atLineEnd) {
				quoted = !(fenceOpen && !fenceQuoted);
				markerEnd = source[after] === " " ? after + 1 : after;
			}
		}

		if (quoted) {
			markers.push([lineStart, markerEnd]);

			if (runStart === -1) runStart = lineStart;

			runEnd = lineEnd;
		} else if (runStart !== -1) {
			runs.push([runStart, runEnd]);
			runStart = -1;

			if (fenceQuoted) {
				fenceOpen = false;
				fenceQuoted = false;
			}
		}

		const contentStart = quoted ? markerEnd : lineStart;

		if (FENCE_LINE.test(source.slice(contentStart, lineEnd))) {
			if (fenceOpen) {
				fenceOpen = false;
				fenceQuoted = false;
			} else {
				fenceOpen = true;
				fenceQuoted = quoted;
			}
		}

		if (nl === -1) break;

		lineStart = nl + 1;
	}

	if (runStart !== -1) runs.push([runStart, runEnd]);

	return { runs, markers };
};

/**
 * Removes every quote marker, returning the stripped text and a map from each
 * of its indices back to the source index it came from
 */
const stripQuoteMarkers = (
	source: string,
	markers: Array<[number, number]>,
): { stripped: string; toSource: number[] } => {
	let stripped = "";
	const toSource: number[] = [];
	let cursor = 0;

	for (const [start, end] of markers) {
		for (let i = cursor; i < start; i++) {
			toSource.push(i);
			stripped += source[i];
		}

		cursor = Math.max(cursor, end);
	}

	for (let i = cursor; i < source.length; i++) {
		toSource.push(i);
		stripped += source[i];
	}

	toSource.push(source.length);

	return { stripped, toSource };
};

const MULTILINE_BLOCK_KINDS = new Set<MarkdownTokenKind>([
	"codeblock",
	"heading",
	"list",
	"subtext",
]);

/**
 * Whether a block token starts inside a quote and ends outside it, or vice
 * versa. Inline tokens are allowed to straddle a quote.
 */
const crossesQuoteBoundary = (
	token: MarkdownToken,
	runs: Array<[number, number]>,
): boolean => {
	if (!MULTILINE_BLOCK_KINDS.has(token.kind)) return false;

	const inQuote = (index: number): boolean => {
		return runs.some(([start, end]) => index >= start && index < end);
	};

	const [start, end] = token.content;

	return inQuote(start) !== inQuote(Math.max(start, end - 1));
};

/**
 * Walks the mdast tree for a raw message and returns every formatting span
 */
export const tokenizeMarkdown = (source: string): MarkdownToken[] => {
	const { runs, markers } = scanQuoteLines(source);

	if (markers.length === 0) return tokenizeUnquoted(source);

	const { stripped, toSource } = stripQuoteMarkers(source, markers);

	const at = (index: number): number => {
		return toSource[index] ?? source.length;
	};

	const tokens: MarkdownToken[] = [];

	for (const token of tokenizeUnquoted(stripped)) {
		const mapped: MarkdownToken = {
			...token,
			markers: token.markers.map(
				([start, end]) => [at(start), at(end)] as [number, number],
			),
			content: [at(token.content[0]), at(token.content[1])],
		};

		if (crossesQuoteBoundary(mapped, runs)) continue;

		tokens.push(mapped);
	}

	for (const [start, end] of runs) {
		tokens.push({
			kind: "quote",
			markers: markers.filter(
				([markerStart]) => markerStart >= start && markerStart < end,
			),
			content: [start, end],
		});
	}

	return tokens.sort((a, b) => a.content[0] - b.content[0]);
};

const tokenizeUnquoted = (source: string): MarkdownToken[] => {
	const masked = maskLiteralSequences(source);
	const tree = fromMarkdown(masked, FROM_MARKDOWN_OPTIONS);
	const tokens: MarkdownToken[] = [];

	const visit = (node: Nodes, depth = 0): void => {
		switch (node.type) {
			case "strong": {
				const w = wrapMarkers(node);

				if (w) {
					tokens.push({
						kind: source[offset(node)] === "_" ? "underline" : "bold",
						...w,
					});
				}

				break;
			}
			case "emphasis": {
				const w = wrapMarkers(node);

				if (w) tokens.push({ kind: "italic", ...w });

				break;
			}
			case "delete": {
				const w = wrapMarkers(node);

				if (w) tokens.push({ kind: "strikethrough", ...w });

				break;
			}
			case "inlineCode": {
				const start = offset(node);
				const end = endOffset(node);
				let n = 0;

				while (source[start + n] === "`") n++;

				const contentStart = start + n;
				const contentEnd = end - n;

				if (contentEnd > contentStart) {
					tokens.push({
						kind: "code",
						markers: [
							[start, contentStart],
							[contentEnd, end],
						],
						content: [contentStart, contentEnd],
					});
				}

				break;
			}
			case "link": {
				const kids = node.children;

				if (kids.length && node.url) {
					const start = offset(node);
					const end = endOffset(node);
					const contentStart = offset(kids[0]);
					const contentEnd = endOffset(kids[kids.length - 1]);

					const suppressEmbed =
						source[start] === "<" ||
						MASKED_SUPPRESSED_DESTINATION.test(source.slice(contentEnd, end));

					tokens.push({
						kind: "link",
						markers: [
							[start, contentStart],
							[contentEnd, end],
						],
						content: [contentStart, contentEnd],
						uri: node.url,
						...(suppressEmbed ? { suppressEmbed } : {}),
					});
				}

				break;
			}
			case "code": {
				const start = offset(node);
				const end = endOffset(node);
				const fenceChar = source[start];

				if (fenceChar === "`" || fenceChar === "~") {
					const firstNewline = source.indexOf("\n", start);

					if (firstNewline !== -1 && firstNewline < end) {
						const contentStart = firstNewline + 1;
						let contentEnd = source.lastIndexOf("\n", end - 1);

						if (contentEnd < contentStart) contentEnd = contentStart;

						tokens.push({
							kind: "codeblock",
							markers: [
								[start, contentStart],
								[contentEnd, end],
							],
							content: [contentStart, contentEnd],
							lang: node.lang || undefined,
						});
					}
				}

				break;
			}
			case "heading": {
				if (node.depth > 3 || source[offset(node)] !== "#") break;

				const w = wrapMarkers(node);

				if (w) tokens.push({ kind: "heading", level: node.depth, ...w });

				break;
			}
			case "text": {
				tokens.push(...escapeTokens(masked, offset(node), endOffset(node)));

				break;
			}
			case "list": {
				for (const item of node.children) {
					if (item.type !== "listItem") continue;

					const para =
						item.children.find((k) => k.type === "paragraph") ??
						item.children[0];

					if (!para) continue;

					const contentStart = offset(para);
					let contentEnd = endOffset(para);
					const nl = source.indexOf("\n", contentStart);

					if (nl !== -1 && nl < contentEnd) contentEnd = nl;
					if (contentEnd <= contentStart) continue;

					tokens.push({
						kind: "list",
						ordered: Boolean(node.ordered),
						indent: depth,
						markers: [[offset(item), contentStart]],
						content: [contentStart, contentEnd],
					});
				}

				break;
			}
		}

		if ("children" in node) {
			const childDepth = node.type === "list" ? depth + 1 : depth;

			for (const child of node.children) visit(child, childDepth);
		}
	};

	visit(tree);

	const codeRanges = tokens
		.filter((t) => t.kind === "code" || t.kind === "codeblock")
		.map(
			(t) =>
				[t.markers[0][0], (t.markers[1] ?? t.markers[0])[1]] as [
					number,
					number,
				],
		);

	const insideCode = (index: number): boolean => {
		return codeRanges.some(([s, e]) => index >= s && index < e);
	};

	const subtextRe = /(^|\n)([ \t]{0,3}-#[ \t])([^\n]*)/g;

	let sub: RegExpExecArray | null;

	while ((sub = subtextRe.exec(masked))) {
		const lineStart = sub.index + sub[1].length;
		const markerEnd = lineStart + sub[2].length;
		const contentEnd = markerEnd + sub[3].length;

		if (contentEnd <= markerEnd || insideCode(lineStart)) continue;

		tokens.push({
			kind: "subtext",
			markers: [[lineStart, markerEnd]],
			content: [markerEnd, contentEnd],
		});
	}

	const spoilerRe = /\|\|((?:\\.|[^\n\\])+?)\|\|/g;

	let sp: RegExpExecArray | null;

	while ((sp = spoilerRe.exec(masked))) {
		const start = sp.index;
		const end = start + sp[0].length;
		const contentStart = start + 2;
		const contentEnd = end - 2;

		if (isEscapedAt(masked, start)) {
			spoilerRe.lastIndex = start + 1;

			continue;
		}

		if (contentEnd <= contentStart || insideCode(start)) continue;

		tokens.push({
			kind: "spoiler",
			markers: [
				[start, contentStart],
				[contentEnd, end],
			],
			content: [contentStart, contentEnd],
		});
	}

	return tokens.sort((a, b) => a.content[0] - b.content[0]);
};

const buildFeature = (token: MarkdownToken): Feature => {
	switch (token.kind) {
		case "codeblock":
			return {
				$type: "social.colibri.beta.richtext.facet#codeblock",
				...(token.lang ? { lang: token.lang } : {}),
			};
		case "link":
			return {
				$type: "social.colibri.beta.richtext.facet#link",
				uri: token.uri ?? "",
			} as Feature;
		case "heading":
			return {
				$type: "social.colibri.beta.richtext.facet#heading",
				level: token.level ?? 1,
			};
		case "list":
			return {
				$type: "social.colibri.beta.richtext.facet#list",
				ordered: Boolean(token.ordered),
				...(token.indent ? { indent: token.indent } : {}),
			};
		default:
			return { $type: FEATURE_TYPE[token.kind] ?? "" } as Feature;
	}
};

/**
 * An additional facet to carry through marker stripping
 */
export interface SourceFacet {
	start: number;
	end: number;
	features: Feature[];
}

export interface ParsedMarkdown {
	text: string;
	facets: Array<ColibriRichTextFacet>;
	suppressedEmbeds: string[];
}

export interface ParseMarkdownOptions {
	allowLink?: (label: string, uri: string) => boolean;
	autolink?: boolean;
}

const tokenSpan = (token: MarkdownToken): [number, number] => {
	const first = token.markers[0] ?? token.content;
	const last = token.markers[token.markers.length - 1] ?? token.content;

	return [
		Math.min(first[0], token.content[0]),
		Math.max(last[1], token.content[1]),
	];
};

const autolinkFacets = (
	source: string,
	tokens: MarkdownToken[],
): SourceFacet[] => {
	const blocked = tokens
		.filter(
			(token) =>
				token.kind === "code" ||
				token.kind === "codeblock" ||
				token.kind === "link",
		)
		.map(tokenSpan);

	let masked = source;

	for (const token of tokens) {
		if (token.kind === "escape") continue;

		for (const [start, end] of token.markers) {
			masked =
				masked.slice(0, start) + " ".repeat(end - start) + masked.slice(end);
		}
	}

	return findAutolinks(masked)
		.filter(
			(link) =>
				!blocked.some(([start, end]) => link.start < end && link.end > start),
		)
		.map((link) => ({
			start: link.start,
			end: link.end,
			features: [
				{
					$type: "social.colibri.beta.richtext.facet#link",
					uri: link.uri,
				} as Feature,
			],
		}));
};

/**
 * Collapses spans into an ascending, non-overlapping list
 */
const mergeSpans = (
	spans: Array<[number, number]>,
): Array<[number, number]> => {
	const sorted = [...spans]
		.filter(([start, end]) => end > start)
		.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

	const merged: Array<[number, number]> = [];

	for (const [start, end] of sorted) {
		const last = merged[merged.length - 1];

		if (last && start <= last[1]) {
			if (end > last[1]) last[1] = end;
		} else {
			merged.push([start, end]);
		}
	}

	return merged;
};

const removeRanges = (
	source: string,
	ranges: Array<[number, number]>,
): { text: string; mapToClean: (index: number) => number } => {
	const removed = mergeSpans(ranges);

	let text = "";
	let cursor = 0;

	for (const [start, end] of removed) {
		text += source.slice(cursor, start);
		cursor = end;
	}

	text += source.slice(cursor);

	const mapToClean = (index: number): number => {
		let delta = 0;

		for (const [start, end] of removed) {
			if (end <= index) delta += end - start;
			else if (start < index) delta += index - start;
		}

		return index - delta;
	};

	return { text, mapToClean };
};

/**
 * Parses raw markdown source into the stored representation
 */
export const parseMarkdown = (
	source: string,
	extra: SourceFacet[] = [],
	options?: ParseMarkdownOptions,
): ParsedMarkdown => {
	const allowLink = options?.allowLink;

	const tokens = tokenizeMarkdown(source).filter(
		(t) =>
			t.kind !== "link" ||
			!allowLink ||
			allowLink(source.slice(t.content[0], t.content[1]), t.uri ?? ""),
	);

	const { text, mapToClean } = removeRanges(
		source,
		tokens.flatMap((t) => t.markers),
	);

	const cleanToByte = (index: number): number => {
		return encoder.encode(text.slice(0, index)).length;
	};

	const facets: Array<ColibriRichTextFacet> = [];

	const pushFacet = (
		startStr: number,
		endStr: number,
		features: Feature[],
	): void => {
		const cleanStart = mapToClean(startStr);
		const cleanEnd = mapToClean(endStr);

		if (cleanEnd <= cleanStart) return;

		facets.push({
			$type: "social.colibri.beta.richtext.facet",
			index: {
				$type: "social.colibri.beta.richtext.facet#byteSlice",
				byteStart: cleanToByte(cleanStart),
				byteEnd: cleanToByte(cleanEnd),
			},
			features,
		});
	};

	for (const token of tokens) {
		if (token.content[1] <= token.content[0]) continue;

		pushFacet(token.content[0], token.content[1], [buildFeature(token)]);
	}

	for (const token of tokens) {
		if (token.kind !== "escape") continue;

		const [at] = token.content;
		const shortcode = ESCAPED_SHORTCODE.exec(source.slice(at));

		if (!shortcode) continue;

		pushFacet(at, at + shortcode[0].length, [
			{ $type: LITERAL_SHORTCODE_FEATURE } as unknown as Feature,
		]);
	}

	const autolinks = options?.autolink ? autolinkFacets(source, tokens) : [];

	for (const ex of [...extra, ...autolinks]) {
		pushFacet(ex.start, ex.end, ex.features);
	}

	facets.sort(
		(a, b) =>
			a.index.byteStart - b.index.byteStart ||
			a.index.byteEnd - b.index.byteEnd,
	);

	const suppressedEmbeds = [
		...new Set(
			tokens
				.filter((t) => t.kind === "link" && t.suppressEmbed && t.uri)
				.map((t) => t.uri as string),
		),
	];

	return { text, facets, suppressedEmbeds };
};

const byteIndexMap = (text: string): Map<number, number> => {
	const map = new Map<number, number>();
	let byte = 0;
	let i = 0;

	while (i < text.length) {
		map.set(byte, i);

		const codePoint = text.codePointAt(i) as number;

		byte +=
			codePoint < 0x80
				? 1
				: codePoint < 0x800
					? 2
					: codePoint < 0x10000
						? 3
						: 4;

		i += codePoint > 0xffff ? 2 : 1;
	}

	map.set(byte, i);

	return map;
};

const featureKind = (feature: Feature): string => {
	return (feature.$type ?? "").split("#")[1] ?? "";
};

interface Line {
	start: number;
	end: number;
	blank: boolean;
}

const scanLines = (text: string): Line[] => {
	const lines: Line[] = [];
	let start = 0;

	for (;;) {
		const nl = text.indexOf("\n", start);
		const end = nl === -1 ? text.length : nl;
		let content = end;

		while (content > start && /[ \t\r]/.test(text[content - 1])) content--;

		lines.push({ start, end, blank: content === start });

		if (nl === -1) break;

		start = nl + 1;
	}

	return lines;
};

export const normalizeWhitespace = <
	T extends { text: string; facets: Array<ColibriRichTextFacet> },
>(
	input: T,
): T => {
	const { text, facets } = input;

	if (!text) return input;

	const byteToStr = byteIndexMap(text);

	const toStr = (byte: number): number => {
		return byteToStr.get(byte) ?? text.length;
	};

	const protectedRanges: Array<[number, number]> = [];
	const headingEnds: number[] = [];

	for (const facet of facets) {
		for (const feature of facet.features) {
			const kind = featureKind(feature);

			if (kind === "codeblock") {
				protectedRanges.push([
					toStr(facet.index.byteStart),
					toStr(facet.index.byteEnd) + 1,
				]);
			} else if (kind === "heading") {
				headingEnds.push(toStr(facet.index.byteEnd));
			}
		}
	}

	const isProtected = (from: number, to: number): boolean => {
		return protectedRanges.some(([start, end]) => from < end && to > start);
	};

	const lines = scanLines(text);
	const ranges: Array<[number, number]> = [];

	const headingLines = new Set<number>();

	for (const end of headingEnds) {
		const index = lines.findIndex(
			(line) => end >= line.start && end <= line.end,
		);

		if (index !== -1) headingLines.add(index);
	}

	let blankRunStart = -1;

	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];

		if (!line.blank) {
			let content = line.end;

			while (content > line.start && /[ \t\r]/.test(text[content - 1])) {
				content--;
			}

			if (content < line.end && !isProtected(content, line.end)) {
				ranges.push([content, line.end]);
			}

			blankRunStart = -1;

			continue;
		}

		if (blankRunStart === -1) blankRunStart = i;
		if (isProtected(line.start, line.end + 1)) continue;

		if (headingLines.has(blankRunStart - 1)) {
			ranges.push([line.start, Math.min(line.end + 1, text.length)]);
		} else if (line.end > line.start) {
			ranges.push([line.start, line.end]);
		}
	}

	const leading = text.length - text.trimStart().length;

	if (leading > 0 && !isProtected(0, leading)) ranges.push([0, leading]);

	const trailing = text.length - text.trimEnd().length;

	if (trailing > 0 && !isProtected(text.length - trailing, text.length)) {
		ranges.push([text.length - trailing, text.length]);
	}

	if (ranges.length === 0) return input;

	const { text: cleaned, mapToClean } = removeRanges(text, ranges);

	const cleanToByte = (index: number): number => {
		return encoder.encode(cleaned.slice(0, index)).length;
	};

	const mapped: Array<ColibriRichTextFacet> = [];

	for (const facet of facets) {
		const byteStart = cleanToByte(mapToClean(toStr(facet.index.byteStart)));
		const byteEnd = cleanToByte(mapToClean(toStr(facet.index.byteEnd)));

		if (byteEnd <= byteStart) continue;

		mapped.push({ ...facet, index: { ...facet.index, byteStart, byteEnd } });
	}

	return { ...input, text: cleaned, facets: mapped };
};

const ATOM_KIND = new Set([
	"mention",
	"bridgedMention",
	"channel",
	"role",
	"time",
	"customEmoji",
]);

export interface SourceAtom {
	start: number;
	end: number;
	feature: Feature;
}

export interface SourceWithAtoms {
	source: string;
	atoms: SourceAtom[];
}

interface BlockPrefix {
	list?: string;
	heading?: string;
	subtext?: string;
}

export const resolveListDepths = (
	items: Array<{ indent?: number; indentWidth: number }>,
): number[] => {
	if (items.some((item) => item.indent !== undefined)) {
		return items.map((item) => Math.max(0, item.indent ?? 0));
	}

	const widths: number[] = [];

	return items.map((item) => {
		while (widths.length && widths[widths.length - 1] > item.indentWidth) {
			widths.pop();
		}

		if (!widths.length || widths[widths.length - 1] < item.indentWidth) {
			widths.push(item.indentWidth);
		}

		return widths.length - 1;
	});
};

const TAB_WIDTH = 4;

export const indentWidthAt = (
	charAt: (index: number) => string | undefined,
	index: number,
): number => {
	let lineStart = index;

	while (lineStart > 0 && charAt(lineStart - 1) !== "\n") lineStart--;

	let width = 0;

	for (let i = lineStart; i < index; i++) {
		const char = charAt(i);

		if (char === " ") width += 1;
		else if (char === "\t") width += TAB_WIDTH;
		else return 0;
	}

	return width;
};

export const isSingleLineGap = (
	charAt: (index: number) => string | undefined,
	from: number,
	to: number,
): boolean => {
	let breaks = 0;

	for (let i = from; i < to; i++) {
		const char = charAt(i);

		if (char === "\n") breaks++;
		else if (char !== " " && char !== "\t" && char !== "\r") return false;
	}

	return breaks === 1;
};

const AUTOLINK_URI_RE = /^(?:https?:\/\/|at:\/\/|at:space\/)\S+$/i;
const AUTOLINK_TRAILING_RE = /[.,;:!?'"\u2018\u2019\u201c\u201d\])}]$/;

const isAutolinkable = (
	text: string,
	start: number,
	end: number,
	uri: string,
): boolean => {
	const label = text.slice(start, end);

	if (label.trim() !== uri) return false;

	if (!AUTOLINK_URI_RE.test(uri) || AUTOLINK_TRAILING_RE.test(uri)) {
		return false;
	}

	const uriStart = start + label.indexOf(uri);
	const uriEnd = uriStart + uri.length;
	const before = uriStart === 0 ? "" : text[uriStart - 1];
	const after = uriEnd >= text.length ? "" : text[uriEnd];

	return (
		(before === "" || /[\s(]/.test(before)) &&
		(after === "" || /\s/.test(after))
	);
};

interface BuiltSource extends SourceWithAtoms {
	textAt: Map<number, number>;
}

const ANGLE_AUTOLINK_URI_RE = /^[a-z][a-z0-9+.-]{1,31}:[^\s<>]*$/i;
const ANGLE_DESTINATION_RE = /^[^\n<>]*$/;

const linkMarkers = (
	label: string,
	uri: string,
	suppressed: boolean,
): [string, string] => {
	if (!suppressed) return ["[", `](${uri})`];
	if (label === uri && ANGLE_AUTOLINK_URI_RE.test(uri)) return ["<", ">"];
	if (ANGLE_DESTINATION_RE.test(uri)) return ["[", `](<${uri}>)`];

	return ["[", `](${uri})`];
};

const buildSource = (
	text: string,
	facets: Array<ColibriRichTextFacet>,
	escapes: Set<number>,
	suppressed: ReadonlySet<string>,
): BuiltSource => {
	const byteToStr = byteIndexMap(text);

	const toStr = (byte: number): number => {
		return byteToStr.get(byte) ?? text.length;
	};

	const charAt = (index: number): string | undefined => {
		return text[index];
	};

	const opensAt = new Map<number, string[]>();
	const closesAt = new Map<number, string[]>();

	const addMarker = (
		map: Map<number, string[]>,
		index: number,
		value: string,
	) => {
		const arr = map.get(index);

		if (arr) arr.push(value);
		else map.set(index, [value]);
	};

	const blockPrefixAt = new Map<number, BlockPrefix>();

	const setPrefix = (
		index: number,
		kind: keyof BlockPrefix,
		value: string,
	): void => {
		const prefix = blockPrefixAt.get(index);

		if (!prefix) {
			blockPrefixAt.set(index, { [kind]: value });
		} else if (prefix[kind] === undefined) {
			prefix[kind] = value;
		}
	};

	const codeblocks: Array<[number, number, string]> = [];
	const atomStarts = new Map<number, { end: number; feature: Feature }>();

	const listFacets: Array<{
		start: number;
		end: number;
		ordered: boolean;
		indent?: number;
		indentWidth: number;
	}> = [];

	const quoteRanges: Array<[number, number]> = [];

	for (const facet of facets) {
		const start = toStr(facet.index.byteStart);
		const end = toStr(facet.index.byteEnd);

		for (const feature of facet.features) {
			const kind = featureKind(feature);
			const inline = INLINE_MARKER[kind as MarkdownTokenKind];

			if (inline) {
				addMarker(opensAt, start, inline);
				addMarker(closesAt, end, inline);
			} else if (kind === "link") {
				const uri = "uri" in feature ? feature.uri : "";
				const embedSuppressed = suppressed.has(uri);

				if (!embedSuppressed && isAutolinkable(text, start, end, uri)) continue;

				const [open, close] = linkMarkers(
					text.slice(start, end),
					uri,
					embedSuppressed,
				);

				addMarker(opensAt, start, open);
				addMarker(closesAt, end, close);
			} else if (kind === "codeblock") {
				if (end > start) {
					codeblocks.push([
						start,
						end,
						"lang" in feature && feature.lang ? feature.lang : "",
					]);
				}
			} else if (kind === "heading") {
				const level = "level" in feature ? Number(feature.level) || 1 : 1;

				setPrefix(start, "heading", `${"#".repeat(Math.min(3, level))} `);
			} else if (kind === "subtext") {
				setPrefix(start, "subtext", "-# ");
			} else if (kind === "list") {
				listFacets.push({
					start,
					end,
					ordered: "ordered" in feature && Boolean(feature.ordered),
					indent:
						"indent" in feature && feature.indent !== undefined
							? Number(feature.indent)
							: undefined,
					indentWidth: indentWidthAt(charAt, start),
				});
			} else if (kind === "quote") {
				quoteRanges.push([start, end]);
			} else if (ATOM_KIND.has(kind)) {
				atomStarts.set(start, { end, feature });
			}
		}
	}

	listFacets.sort((a, b) => a.start - b.start);

	const depths = resolveListDepths(listFacets);
	const counters: number[] = [];
	let prevEnd = -1;
	let prevStart = -1;

	for (const [i, lf] of listFacets.entries()) {
		if (lf.start === prevStart) continue;

		const depth = depths[i];

		if (prevEnd < 0 || !isSingleLineGap(charAt, prevEnd, lf.start)) {
			counters.length = 0;
		} else if (counters.length > depth + 1) {
			counters.length = depth + 1;
		}

		if (lf.ordered) {
			counters[depth] = (counters[depth] ?? 0) + 1;
			setPrefix(lf.start, "list", `${counters[depth]}. `);
		} else {
			counters[depth] = 0;
			setPrefix(lf.start, "list", "- ");
		}

		prevEnd = lf.end;
		prevStart = lf.start;
	}

	codeblocks.sort((a, b) => a[0] - b[0]);

	const quoteLineStarts = new Set<number>();

	for (const [qs, qe] of quoteRanges) {
		quoteLineStarts.add(qs);

		for (let p = qs; p < qe; p++) {
			if (text[p] === "\n") quoteLineStarts.add(p + 1);
		}
	}

	const insideQuote = (index: number): boolean => {
		return quoteRanges.some(([qs, qe]) => index >= qs && index < qe);
	};

	let out = "";
	let i = 0;
	const atoms: SourceAtom[] = [];
	const textAt = new Map<number, number>();

	let pending: {
		cleanEnd: number;
		feature: Feature;
		sourceStart: number;
	} | null = null;

	while (i <= text.length) {
		const fence = codeblocks.find(([s]) => s === i);

		if (pending && i === pending.cleanEnd) {
			atoms.push({
				start: pending.sourceStart,
				end: out.length,
				feature: pending.feature,
			});

			pending = null;
		}

		const closers = closesAt.get(i);

		if (closers) for (const m of [...closers].reverse()) out += m;

		if (quoteLineStarts.has(i)) out += "> ";
		if (i === text.length) break;

		if (fence) {
			const prefix = insideQuote(i) ? "> " : "";

			out += `\`\`\`${fence[2]}\n`;

			out += text
				.slice(i, fence[1])
				.split("\n")
				.map((line) => prefix + line)
				.join("\n");

			out += `\n${prefix}\`\`\``;
			i = Math.max(fence[1], i + 1);

			continue;
		}

		const blockPrefix = blockPrefixAt.get(i);

		if (blockPrefix) {
			out += blockPrefix.list ?? "";
			out += blockPrefix.heading ?? "";
			out += blockPrefix.subtext ?? "";
		}

		const openers = opensAt.get(i);

		if (openers) for (const m of openers) out += m;

		const atom = atomStarts.get(i);

		if (atom) {
			pending = {
				cleanEnd: atom.end,
				feature: atom.feature,
				sourceStart: out.length,
			};
		}

		if (escapes.has(i)) out += "\\";
		if (!pending) textAt.set(out.length, i);

		out += text[i];
		i++;
	}

	return { source: out, atoms, textAt };
};

const MAX_ESCAPE_ROUNDS = 8;

const literalRanges = (
	text: string,
	facets: Array<ColibriRichTextFacet>,
): Array<[number, number]> => {
	const byteToStr = byteIndexMap(text);

	const toStr = (byte: number): number => {
		return byteToStr.get(byte) ?? text.length;
	};

	return facets
		.filter((facet) =>
			facet.features.some((feature) => {
				const kind = featureKind(feature);

				return kind === "code" || kind === "codeblock";
			}),
		)
		.map((facet) => [toStr(facet.index.byteStart), toStr(facet.index.byteEnd)]);
};

const unlinkedAutolinkStarts = (
	text: string,
	facets: Array<ColibriRichTextFacet>,
): number[] => {
	const byteToStr = byteIndexMap(text);

	const toStr = (byte: number): number => {
		return byteToStr.get(byte) ?? text.length;
	};

	const linked = facets
		.filter((facet) =>
			facet.features.some((feature) => featureKind(feature) === "link"),
		)
		.map((facet) => [toStr(facet.index.byteStart), toStr(facet.index.byteEnd)]);

	return findAutolinks(text)
		.filter(
			(link) =>
				!linked.some(([start, end]) => link.start < end && link.end > start),
		)
		.map((link) => link.start);
};

const literalShortcodeStarts = (
	text: string,
	facets: Array<ColibriRichTextFacet>,
): number[] => {
	const byteToStr = byteIndexMap(text);

	return facets
		.filter((facet) =>
			facet.features.some(
				(feature) => featureKind(feature) === "literalShortcode",
			),
		)
		.map((facet) => byteToStr.get(facet.index.byteStart) ?? text.length)
		.filter((index) => text[index] === ":");
};

const escapesNeeded = (built: BuiltSource, text: string): number[] => {
	const needed: number[] = [];

	for (const token of tokenizeMarkdown(built.source)) {
		const fromText = token.markers.find(([start, end]) => {
			for (let p = start; p < end; p++) {
				if (built.textAt.has(p)) return true;
			}

			return false;
		});

		if (!fromText) continue;

		for (let p = fromText[0]; p < fromText[1]; p++) {
			const index = built.textAt.get(p);

			if (index !== undefined && ASCII_PUNCTUATION.test(text[index])) {
				needed.push(index);
			}
		}
	}

	return needed;
};

/**
 * The inverse of {@link parseMarkdown}: rebuilds raw markdown source from stored
 * clean text + facets, re-injecting the literal syntax markers so the editor can
 * show them
 */
export const facetsToSource = (
	text: string,
	facets: Array<ColibriRichTextFacet>,
	suppressedEmbeds: ReadonlyArray<string> = [],
): SourceWithAtoms => {
	const suppressed = new Set(suppressedEmbeds);
	const literal = literalRanges(text, facets);

	const escapable = (index: number): boolean => {
		return !literal.some(([start, end]) => index >= start && index < end);
	};

	const escapes = new Set([
		...unlinkedAutolinkStarts(text, facets).filter(escapable),
		...literalShortcodeStarts(text, facets),
	]);

	let built = buildSource(text, facets, escapes, suppressed);

	for (let round = 0; round < MAX_ESCAPE_ROUNDS; round++) {
		const added = escapesNeeded(built, text).filter(
			(index) => escapable(index) && !escapes.has(index),
		);

		if (added.length === 0) break;

		for (const index of added) escapes.add(index);

		built = buildSource(text, facets, escapes, suppressed);
	}

	return { source: built.source, atoms: built.atoms };
};
