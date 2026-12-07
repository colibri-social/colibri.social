import type { CommunityView } from "@colibri-social/sdk";
import type { HiddenMessageChoice } from "@colibri-social/ui";

export const canSeeHiddenMessages = (space: CommunityView | undefined) => {
	return (
		!!space?.viewer?.isOwner ||
		!!space?.viewer?.permissions?.includes("label.apply")
	);
};

export const hiddenMessageChoiceOf = (
	override: boolean | undefined,
): HiddenMessageChoice => {
	return override === undefined ? "default" : override ? "hide" : "show";
};

export const hiddenMessageOverrideOf = (
	choice: HiddenMessageChoice,
): boolean | undefined => {
	return choice === "default" ? undefined : choice === "hide";
};
