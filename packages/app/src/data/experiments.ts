import type { Experiment } from "@colibri-social/ui";
import type { PreferenceStore } from "./preferences/store";

export type ExperimentDefinition = {
	id: `${string}-v${number}`;
	name: string;
	description: string;
};

export const VOICE_RELAY_EXPERIMENT = "voice-relay-only-v1";
export const WEBTILES_EXPERIMENT = "webtiles-v1";

const EXPERIMENTS: readonly ExperimentDefinition[] = [
	{
		id: VOICE_RELAY_EXPERIMENT,
		name: "Route calls through the relay",
		description:
			"Sends call audio and video through Cloudflare's relay instead of directly, to test calls on strict networks.",
	},
	{
		id: WEBTILES_EXPERIMENT,
		name: "Webtiles",
		description:
			"Shows webtile links as chips and playable embeds. Outside Chromium-based browsers, tiles may be able to send what you type into them to third parties.",
	},
];

export const experimentViews = (
	enabled: readonly string[],
	definitions: readonly ExperimentDefinition[] = EXPERIMENTS,
): Experiment[] => {
	return definitions.map((definition) => ({
		id: definition.id,
		name: definition.name,
		description: definition.description,
		enabled: enabled.includes(definition.id),
	}));
};

export const isExperimentOn = (
	preferences: Pick<PreferenceStore, "client">,
	id: string,
) => {
	return preferences.client().experiments.includes(id);
};

export const setExperiment = (
	preferences: Pick<PreferenceStore, "client" | "setClient">,
	id: string,
	enabled: boolean,
) => {
	const current = preferences.client().experiments;

	const next = enabled
		? [...new Set([...current, id])]
		: current.filter((entry) => entry !== id);

	return preferences.setClient({ experiments: next });
};
