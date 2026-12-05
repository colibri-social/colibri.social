import { createMemo, untrack } from "solid-js";
import type { GroupableMessage } from "../../utils/message-groups";
import type { FeedRow } from "./message-list-feed";
import {
	buildMessageEntries,
	classifyChange,
	createEntryCell,
	type ListChange,
} from "./message-list-model";

export type ListModel<T extends GroupableMessage> = {
	rows: FeedRow<T>[];
	keys: string[];
	indexOf: Map<string, number>;
	shift: boolean;
	firstUnread?: string;
};

export type ListChangeDetails<T extends GroupableMessage> = {
	change: ListChange;
	previous: string[];
	next: string[];
	indexOf: Map<string, number>;
	firstUnread: string | undefined;
	appended: readonly T[];
};

export type ListModelOptions<T extends GroupableMessage> = {
	messages: () => readonly T[];
	getKey: (message: T) => string;
	unreadAfter: () => string | undefined;
	seamAfter: () => string | undefined;
	onChange: (details: ListChangeDetails<T>) => void;
};

export const createListModel = <T extends GroupableMessage>(
	options: ListModelOptions<T>,
) => {
	const rowsByKey = new Map<string, FeedRow<T>>();
	let keys: string[] = [];

	const rowFor = (entry: ReturnType<typeof buildMessageEntries<T>>[number]) => {
		const existing = rowsByKey.get(entry.key);

		if (existing) {
			existing.write(entry);

			return existing;
		}

		const cell = createEntryCell(entry);

		const row: FeedRow<T> = {
			key: entry.key,
			entry: () => cell.entry,
			write: cell.write,
		};

		rowsByKey.set(entry.key, row);

		return row;
	};

	return createMemo<ListModel<T>>(() => {
		const messages = options.messages();

		const entries = buildMessageEntries(
			messages,
			options.getKey,
			options.unreadAfter(),
			undefined,
			options.seamAfter(),
		);

		const nextKeys = entries.map((entry) => entry.key);
		const change = classifyChange(keys, nextKeys);
		const previous = keys;
		const indexOf = new Map(nextKeys.map((key, index) => [key, index]));
		const unreadIndex = entries.findIndex((entry) => entry.unreadStart);
		const firstUnread = entries[unreadIndex]?.key;
		const appended = change === "append" ? messages.slice(previous.length) : [];

		untrack(() =>
			options.onChange({
				change,
				previous,
				next: nextKeys,
				indexOf,
				firstUnread,
				appended,
			}),
		);

		const rows = entries.map(rowFor);

		for (const key of rowsByKey.keys()) {
			if (!indexOf.has(key)) rowsByKey.delete(key);
		}

		keys = nextKeys;

		return {
			rows,
			keys: nextKeys,
			indexOf,
			shift: change === "prepend",
			firstUnread,
		};
	});
};
