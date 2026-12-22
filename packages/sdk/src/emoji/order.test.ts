import { describe, expect, it } from "vitest";
import { orderByKeys, orderKeyed, reorderKeys } from "./order.js";

const identity = (key: string) => {
	return key;
};

describe("orderByKeys", () => {
	it("puts listed items first in list order", () => {
		expect(orderByKeys(["a", "b", "c"], ["c", "a"], identity)).toEqual([
			"c",
			"a",
			"b",
		]);
	});

	it("keeps unlisted items in their original order", () => {
		expect(orderByKeys(["d", "b", "c"], ["c"], identity)).toEqual([
			"c",
			"d",
			"b",
		]);
	});

	it("ignores keys that no longer match an item", () => {
		expect(orderByKeys(["a", "b"], ["gone", "b"], identity)).toEqual([
			"b",
			"a",
		]);
	});

	it("leaves the input untouched", () => {
		const items = ["a", "b"];

		orderByKeys(items, ["b"], identity);

		expect(items).toEqual(["a", "b"]);
	});
});

describe("reorderKeys", () => {
	it("moves the group to the front and keeps the other keys after it", () => {
		expect(reorderKeys(["own1", "follow1", "own2"], ["own2", "own1"])).toEqual([
			"own2",
			"own1",
			"follow1",
		]);
	});

	it("adds group keys the order did not hold yet", () => {
		expect(reorderKeys(["follow1"], ["own1"])).toEqual(["own1", "follow1"]);
	});
});

describe("orderKeyed", () => {
	it("orders keyed items among each other and keeps the rest in place", () => {
		const items = ["space", "own:a", "follow:b", "other", "own:c"];

		const keyOf = (item: string) => {
			return item.includes(":") ? item.split(":")[1] : undefined;
		};

		expect(orderKeyed(items, ["c", "b", "a"], keyOf)).toEqual([
			"space",
			"own:c",
			"follow:b",
			"other",
			"own:a",
		]);
	});
});
