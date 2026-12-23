import type { MessageView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import {
	insertSorted,
	isBehind,
	mergeByPlacement,
	oldestPlacement,
	replaceInOrder,
} from "./feed-order";

const message = (rkey: string, placement?: string) => {
	return { rkey, ...(placement ? { placement } : {}) } as MessageView;
};

const rkeys = (list: readonly MessageView[]) => {
	return list.map((entry) => entry.rkey);
};

describe("feed order", () => {
	it("sorts a reply with a skewed rkey below its parent by placement", () => {
		const parent = message("3n4aic7cdm2vv");
		const reply = message("3n4aib5qbiczk", "3n4aic7cdm2vw");

		expect(rkeys(mergeByPlacement([reply], [parent]))).toEqual([
			"3n4aic7cdm2vv",
			"3n4aib5qbiczk",
		]);
	});

	it("mixes views with and without a placement", () => {
		const list = [message("3maaaaaaaaaa2"), message("3mccccccccccc")];
		const moved = message("3m2222222222a", "3mbbbbbbbbbbb");

		expect(rkeys(insertSorted(list, [moved]))).toEqual([
			"3maaaaaaaaaa2",
			"3m2222222222a",
			"3mccccccccccc",
		]);
	});

	it("keeps the later copy when the same message comes twice", () => {
		const stale = message("3maaaaaaaaaa2");
		const placed = message("3maaaaaaaaaa2", "3mzzzzzzzzzzz");
		const other = message("3mccccccccccc");

		const merged = mergeByPlacement([stale, other], [placed]);

		expect(rkeys(merged)).toEqual(["3mccccccccccc", "3maaaaaaaaaa2"]);
		expect(merged[1]?.placement).toBe("3mzzzzzzzzzzz");
	});

	it("reads paging bounds from placements", () => {
		const items = [
			message("3m2222222222a", "3mzzzzzzzzzzz"),
			message("3mccccccccccc"),
		];

		expect(oldestPlacement(items)).toBe("3mccccccccccc");
		expect(isBehind("3mbbbbbbbbbbb", { items, cursor: "c" })).toBe(true);
		expect(isBehind("3mddddddddddd", { items, cursor: "c" })).toBe(false);
	});

	it("moves a held message when its placement changes", () => {
		const list = [message("3mbbbbbbbbbbb"), message("3maaaaaaaaaa2", "3mc")];
		const placed = message("3mbbbbbbbbbbb", "3md");

		expect(rkeys(replaceInOrder(list, 0, placed))).toEqual([
			"3maaaaaaaaaa2",
			"3mbbbbbbbbbbb",
		]);
	});

	it("leaves a message in place when its placement is the same", () => {
		const list = [message("3mccccccccccc"), message("3maaaaaaaaaa2")];
		const edited = { ...message("3mccccccccccc"), text: "Edited" };
		const next = replaceInOrder(list, 0, edited);

		expect(rkeys(next)).toEqual(["3mccccccccccc", "3maaaaaaaaaa2"]);
		expect(next[0]?.text).toBe("Edited");
	});

	it("keeps the known placement when the new copy has none", () => {
		const list = [
			message("3mbbbbbbbbbbb"),
			message("3maaaaaaaaaa2", "3mccccccccccc"),
		];

		const next = replaceInOrder(list, 1, message("3maaaaaaaaaa2"));

		expect(rkeys(next)).toEqual(["3mbbbbbbbbbbb", "3maaaaaaaaaa2"]);
		expect(next[1]?.placement).toBe("3mccccccccccc");
	});
});
