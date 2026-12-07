import type { CustomEmojiPolicy, Did, Facet } from "@colibri-social/sdk";
import { repoOfUri } from "@colibri-social/sdk/emoji";
import { isEmojiFeature } from "./references";

const DEFAULT_EMOJI_POLICY: CustomEmojiPolicy = "all";

export const emojiPolicy = (value: string | undefined): CustomEmojiPolicy => {
	return value === "local" || value === "none" ? value : DEFAULT_EMOJI_POLICY;
};

export const allowsEmojiUri = (
	policy: CustomEmojiPolicy,
	community: Did,
	uri: string,
) => {
	if (policy === "none") return false;
	if (policy === "local") return repoOfUri(uri) === community;

	return true;
};

export const filterEmojiFacets = (
	facets: readonly Facet[],
	allows: (uri: string) => boolean,
): Facet[] => {
	return facets.flatMap((facet) => {
		const features = facet.features.filter((feature) => {
			const value = feature as { $type?: string; uri?: unknown };

			if (!isEmojiFeature(value)) return true;

			return typeof value.uri === "string" && allows(value.uri);
		});

		if (features.length === facet.features.length) return [facet];

		return features.length > 0 ? [{ ...facet, features }] : [];
	});
};
