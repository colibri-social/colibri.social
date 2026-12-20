import type { ColibriRichTextFacet } from "@colibri-social/lib";

export type Feature = ColibriRichTextFacet["features"][number];

const FACET = "social.colibri.beta.richtext.facet#";

export const kindOf = (feature: Feature): string => {
	const type = feature.$type ?? "";

	return type.startsWith(FACET) ? type.slice(FACET.length) : "";
};

export const field = (feature: Feature, key: string): unknown => {
	return (feature as Record<string, unknown>)[key];
};

export const stringField = (feature: Feature, key: string): string => {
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

export const isBlockFeature = (feature: Feature) => {
	return BLOCK_KINDS.has(kindOf(feature));
};

export const isQuoteFacet = (facet: ColibriRichTextFacet) => {
	return facet.features.some((feature) => kindOf(feature) === "quote");
};

export const withoutQuote = (
	facet: ColibriRichTextFacet,
): ColibriRichTextFacet => {
	return {
		...facet,
		features: facet.features.filter((feature) => kindOf(feature) !== "quote"),
	};
};

export const compareBlockFacets = (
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

export const encoder = new TextEncoder();
export const decoder = new TextDecoder();

const snapToCharBoundary = (bytes: Uint8Array, index: number): number => {
	let next = Math.min(Math.max(index, 0), bytes.length);

	while (next < bytes.length && (bytes[next] & 0xc0) === 0x80) next++;

	return next;
};

export const sanitizeFacets = (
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

export const listFeatureOf = (facet: ColibriRichTextFacet) => {
	return facet.features.find((feature) => kindOf(feature) === "list");
};

export const GAP_BYTES = new Set([0x0a, 0x20, 0x09, 0x0d]);
