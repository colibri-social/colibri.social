import { type MessageView, placementOf } from "@colibri-social/sdk";
import type { ChatMessage } from "./types";

export type FailedRow = { rkey: string; message: ChatMessage };

export type LoadedWindow = {
	messages: readonly Pick<MessageView, "rkey" | "placement">[];
	hasOlder: boolean;
	hasNewer: boolean;
};

const inWindow = (rkey: string, loaded: LoadedWindow) => {
	const first = loaded.messages[0];
	const last = loaded.messages.at(-1);

	if (!first || !last) return true;
	if (loaded.hasOlder && rkey < placementOf(first)) return false;

	return !loaded.hasNewer || rkey <= placementOf(last);
};

export const placeFailed = (
	sent: readonly ChatMessage[],
	failed: readonly FailedRow[],
	loaded: LoadedWindow,
): ChatMessage[] => {
	const placed = sent.slice();

	const rows = failed
		.filter((row) => inWindow(row.rkey, loaded))
		.sort((left, right) => (left.rkey < right.rkey ? 1 : -1));

	for (const row of rows) {
		const before = sent.findLastIndex(
			(message) => !!message.view && placementOf(message.view) <= row.rkey,
		);

		placed.splice(before + 1, 0, row.message);
	}

	return placed;
};
