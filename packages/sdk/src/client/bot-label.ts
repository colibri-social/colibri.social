import type { Records } from "../records/records.js";

type SelfLabel = { val: string };

type ProfileValue = Record<string, unknown> & {
	labels?: { values?: unknown };
};

const PROFILE_COLLECTION = "social.colibri.beta.actor.profile";
const SELF_LABELS = "com.atproto.label.defs#selfLabels";
const BOT_LABEL = "bot";

const selfLabels = (value: ProfileValue | undefined): SelfLabel[] => {
	const values = value?.labels?.values;

	if (!Array.isArray(values)) return [];

	return values.filter(
		(label): label is SelfLabel => typeof label?.val === "string",
	);
};

export const markAsBot = async (records: Records): Promise<boolean> => {
	const stored = await records.repo.get(PROFILE_COLLECTION, "self");
	const current = stored?.value as ProfileValue | undefined;
	const labels = selfLabels(current);

	if (labels.some((label) => label.val === BOT_LABEL)) return false;

	const { $type: _type, ...kept } = current ?? { syncBluesky: true };

	await records.repo.put(PROFILE_COLLECTION, "self", {
		...kept,
		labels: {
			$type: SELF_LABELS,
			values: [...labels, { val: BOT_LABEL }],
		},
	});

	return true;
};
