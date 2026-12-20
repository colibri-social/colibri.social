import { normalizeWhitespace } from "@colibri-social/lib";
import type { JSX } from "solid-js";
import { normalizeFacets } from "../../utils/rich-text/normalize-facets";
import { renderBlockRange } from "./block";
import type { RichTextResolvers, TextWithFacets } from "./context";
import {
	compareBlockFacets,
	encoder,
	isBlockFeature,
	sanitizeFacets,
} from "./facet-utils";
import type { SpoilerReveal } from "./facets";
import { renderInlineRange } from "./inline";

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
