import {
	BlueskyClientLogo,
	isBlueskyClientLogoId,
	type ProfileHeaderLink,
} from "@colibri-social/ui";
import { ArrowRightUpIcon } from "@solar-icons/solid/linear/arrow-right-up";
import {
	blueskyClientOf,
	buildBskyProfileUrl,
	type ResolvedBlueskyClient,
} from "../../data/bluesky-client";
import type { PreferenceStore } from "../../data/preferences/store";

const blueskyProfileLink = (
	client: ResolvedBlueskyClient,
	did: string,
): ProfileHeaderLink => {
	return {
		label: `View on ${client.name}`,
		href: buildBskyProfileUrl(client, did),
		icon: isBlueskyClientLogoId(client.id) ? (
			<BlueskyClientLogo client={client.id} />
		) : (
			<ArrowRightUpIcon />
		),
		tint: client.accentColor || undefined,
	};
};

export const blueskyProfileLinks = (
	preferences: Pick<PreferenceStore, "client">,
	did: string,
): ProfileHeaderLink[] => {
	return [blueskyProfileLink(blueskyClientOf(preferences), did)];
};
