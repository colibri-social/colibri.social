import { describe, expect, it } from "vitest";
import { voiceGridColumns, voiceGridFit } from "./voice-grid-fit";

const RATIO = 16 / 9;

const columnsFor = (count: number, width: number, height: number) => {
	return voiceGridFit({ count, width, height, gap: 12, ratio: RATIO });
};

describe("voiceGridFit", () => {
	it("stacks tiles in one column on a tall stage", () => {
		expect(columnsFor(3, 470, 2150)).toBe(1);
		expect(columnsFor(4, 470, 2150)).toBe(1);
	});

	it("puts tiles in one row on a wide, short stage", () => {
		expect(columnsFor(3, 1800, 300)).toBe(3);
		expect(columnsFor(4, 2400, 300)).toBe(4);
	});

	it("forms a balanced grid on a 16:9 stage", () => {
		expect(columnsFor(1, 1600, 900)).toBe(1);
		expect(columnsFor(4, 1600, 900)).toBe(2);
		expect(columnsFor(6, 1600, 900)).toBe(3);
		expect(columnsFor(9, 1600, 900)).toBe(3);
	});

	it("keeps the count table when the size is unknown", () => {
		expect(columnsFor(3, 0, 0)).toBe(voiceGridColumns(3));
		expect(columnsFor(7, 0, 900)).toBe(voiceGridColumns(7));
	});

	it("keeps the count table when another count fits equally well", () => {
		expect(columnsFor(2, 1000, 567.75)).toBe(voiceGridColumns(2));
	});
});
