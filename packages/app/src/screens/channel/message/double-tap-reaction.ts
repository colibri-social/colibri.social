import type { ControlsPreferences } from "../../../data/source";

export type DoubleTapReaction = { emoji: string; uri?: string };

export const doubleTapReactionOf = (
	controls: ControlsPreferences,
	resolve: ((uri: string) => { name: string } | undefined) | undefined,
): DoubleTapReaction => {
	const uri = controls.doubleTapReactionCustomEmoji;
	const custom = uri ? resolve?.(uri) : undefined;

	if (!uri || !custom) return { emoji: controls.doubleTapReactionEmoji };

	return { emoji: `:${custom.name}:`, uri };
};
