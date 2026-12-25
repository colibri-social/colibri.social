import type { CommunityView, MessageView } from "@colibri-social/sdk";
import { isWithheldFrom } from "../channel-summary";
import { canSeeHiddenMessages } from "../preferences/moderation";
import type { PreferenceStore } from "../preferences/store";

export const previewedMessage = (
	messages: readonly MessageView[],
	space: CommunityView,
	viewer: MessageView["author"]["did"],
	preferences: Pick<PreferenceStore, "hidesModerated">,
): MessageView | undefined => {
	const showsHidden =
		canSeeHiddenMessages(space) && !preferences.hidesModerated(space.did);

	return messages.findLast(
		(message) => showsHidden || !isWithheldFrom(message, viewer),
	);
};
