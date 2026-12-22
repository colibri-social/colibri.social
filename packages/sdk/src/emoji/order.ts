/**
 * Sorts `items` by their position in `order`. Items whose key is missing
 * from `order` follow the listed ones and keep their relative order.
 */
export const orderByKeys = <T>(
	items: readonly T[],
	order: readonly string[],
	keyOf: (item: T) => string,
): T[] => {
	const rank = new Map(order.map((key, index) => [key, index]));

	return items
		.map((item, index) => ({
			item,
			index,
			rank: rank.get(keyOf(item)) ?? order.length,
		}))
		.sort((a, b) => a.rank - b.rank || a.index - b.index)
		.map((entry) => entry.item);
};

/**
 * Moves the items of one group to the front of `order` in their new
 * sequence and keeps every other key after them. Use it to save a reorder
 * of one list, such as own packs, without losing the order of another.
 */
export const reorderKeys = (
	order: readonly string[],
	group: readonly string[],
): string[] => {
	const moved = new Set(group);

	return [...group, ...order.filter((key) => !moved.has(key))];
};

/**
 * Sorts only the items that `keyOf` gives a key, by their position in
 * `order`, and leaves every other item where it is. Use it to order own and
 * followed packs among each other inside a longer list.
 */
export const orderKeyed = <T>(
	items: readonly T[],
	order: readonly string[],
	keyOf: (item: T) => string | undefined,
): T[] => {
	const slots = items.flatMap((item, index) =>
		keyOf(item) === undefined ? [] : [index],
	);

	const sorted = orderByKeys(
		slots.map((slot) => items[slot] as T),
		order,
		(item) => keyOf(item) ?? "",
	);

	const result = [...items];

	slots.forEach((slot, index) => {
		result[slot] = sorted[index] as T;
	});

	return result;
};
