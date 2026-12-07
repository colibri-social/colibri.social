import type { MessageView } from "@colibri-social/sdk";

export const newerCursor = (...cursors: (string | undefined)[]) => {
	let newest: string | undefined;

	for (const cursor of cursors) {
		if (cursor !== undefined && (newest === undefined || cursor > newest)) {
			newest = cursor;
		}
	}

	return newest;
};

export const byRkey = (left: MessageView, right: MessageView) => {
	return left.rkey < right.rkey ? -1 : left.rkey > right.rkey ? 1 : 0;
};

export const mergeByRkey = (...lists: (readonly MessageView[])[]) => {
	return [
		...new Map(lists.flat().map((message) => [message.rkey, message])).values(),
	].sort(byRkey);
};

export const oldestRkey = (items: readonly MessageView[]) => {
	return items.reduce<string | undefined>(
		(min, message) => (!min || message.rkey < min ? message.rkey : min),
		undefined,
	);
};

export const isBehind = (
	newest: string,
	page: { items: readonly MessageView[]; cursor?: string },
) => {
	const oldest = oldestRkey(page.items);

	return !!page.cursor && !!oldest && oldest > newest;
};

export const insertSorted = (
	list: readonly MessageView[],
	incoming: readonly MessageView[],
): MessageView[] => {
	const next = list.slice();

	for (const message of [...incoming].sort((a, b) =>
		a.rkey < b.rkey ? -1 : 1,
	)) {
		const at = next.findIndex((entry) => entry.rkey > message.rkey);

		if (at < 0) next.push(message);
		else next.splice(at, 0, message);
	}

	return next;
};

export const inOrder = <T>(
	items: readonly T[],
	order: readonly string[],
	keyOf: (item: T) => string,
) => {
	const rank = new Map(order.map((key, index) => [key, index]));

	return items
		.map((item, index) => ({
			item,
			rank: rank.get(keyOf(item)) ?? order.length + index,
		}))
		.sort((a, b) => a.rank - b.rank)
		.map((entry) => entry.item);
};
