import {
	byPlacement,
	type MessageView,
	placementOf,
} from "@colibri-social/sdk";

export const newerCursor = (...cursors: (string | undefined)[]) => {
	let newest: string | undefined;

	for (const cursor of cursors) {
		if (cursor !== undefined && (newest === undefined || cursor > newest)) {
			newest = cursor;
		}
	}

	return newest;
};

export const mergeByPlacement = (...lists: (readonly MessageView[])[]) => {
	return [
		...new Map(lists.flat().map((message) => [message.rkey, message])).values(),
	].sort(byPlacement);
};

export const oldestPlacement = (items: readonly MessageView[]) => {
	return items.reduce<string | undefined>((min, message) => {
		const placement = placementOf(message);

		return !min || placement < min ? placement : min;
	}, undefined);
};

export const isBehind = (
	newest: string,
	page: { items: readonly MessageView[]; cursor?: string },
) => {
	const oldest = oldestPlacement(page.items);

	return !!page.cursor && !!oldest && oldest > newest;
};

export const insertSorted = (
	list: readonly MessageView[],
	incoming: readonly MessageView[],
): MessageView[] => {
	const next = list.slice();

	for (const message of [...incoming].sort(byPlacement)) {
		const placement = placementOf(message);
		const at = next.findIndex((entry) => placementOf(entry) > placement);

		if (at < 0) next.push(message);
		else next.splice(at, 0, message);
	}

	return next;
};

export const replaceInOrder = (
	list: readonly MessageView[],
	index: number,
	message: MessageView,
): MessageView[] => {
	const held = list[index];

	const placed =
		held?.placement && !message.placement
			? { ...message, placement: held.placement }
			: message;

	if (held && placementOf(held) !== placementOf(placed)) {
		return insertSorted(
			list.filter((_, at) => at !== index),
			[placed],
		);
	}

	const next = list.slice();

	next[index] = placed;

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
