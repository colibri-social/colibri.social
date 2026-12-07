import type { MigrationInfo } from "@colibri-social/sdk";
import { systemLocale } from "@colibri-social/ui";
import type { ChatMessage } from "./message/types";

export const migrationSeamLabel = (
	migration: MigrationInfo,
	handle?: string,
): string => {
	const at = new Date(migration.at);

	const format = new Intl.DateTimeFormat(systemLocale(), {
		day: "numeric",
		month: "long",
		year: "numeric",
	});

	const when = Number.isNaN(at.getTime()) ? "" : ` on ${format.format(at)}`;

	const who = handle ? ` by @${handle}` : "";

	return `Moved to Spaces${who}${when}. Messages above are read-only.`;
};

export const lastLegacyKey = (
	items: readonly ChatMessage[],
): string | undefined => {
	let last: string | undefined;

	for (const item of items) {
		if (item.view?.legacy) last = item.key;
	}

	return last;
};
