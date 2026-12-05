import { describe, expect, it } from "vitest";
import { cornerInset, creaseFrom, sideColumnFrom } from "./display-geometry";

const geometry = (overrides: object = {}) => {
	return {
		width: 951,
		height: 669,
		creases: [],
		corners: { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 },
		safeArea: { top: 0 },
		...overrides,
	};
};

describe("creaseFrom", () => {
	it("reads a full-height division region", () => {
		const crease = creaseFrom(
			geometry({ creases: [{ x: 455.5, y: 0, width: 40, height: 669 }] }),
		);

		expect(crease).toEqual({ start: 455.5, end: 495.5 });
	});

	it("ignores missing and zero-width regions", () => {
		expect(creaseFrom(undefined)).toBeUndefined();
		expect(creaseFrom(geometry())).toBeUndefined();

		expect(
			creaseFrom(
				geometry({ creases: [{ x: 475, y: 0, width: 0, height: 669 }] }),
			),
		).toBeUndefined();
	});
});

describe("cornerInset", () => {
	it("needs no inset without a rounded corner", () => {
		expect(cornerInset(0, 22)).toBe(0);
	});

	it("needs no inset when the header sits below the corner", () => {
		expect(cornerInset(55, 62 + 22)).toBe(0);
	});

	it("pushes the control clear of a corner the header overlaps", () => {
		const inset = cornerInset(60, 22);

		expect(inset).toBeGreaterThan(12);
		expect(inset).toBeLessThan(60);
	});

	it("grows with the corner radius", () => {
		expect(cornerInset(70, 22)).toBeGreaterThan(cornerInset(50, 22));
	});
});

describe("sideColumnFrom", () => {
	it("starts the column below the occlusion on the trailing edge", () => {
		const column = sideColumnFrom(
			geometry({
				safeArea: { top: 0, right: 84 },
				occlusions: [{ x: 867, y: 0, width: 84, height: 124 }],
			}),
		);

		expect(column).toEqual({ center: 48, top: 124 });
	});

	it("needs a right inset and an occlusion on that edge", () => {
		expect(
			sideColumnFrom(
				geometry({ occlusions: [{ x: 867, y: 0, width: 84, height: 124 }] }),
			),
		).toBeUndefined();

		expect(
			sideColumnFrom(
				geometry({
					safeArea: { top: 0, right: 84 },
					occlusions: [{ x: 400, y: 0, width: 120, height: 37 }],
				}),
			),
		).toBeUndefined();
	});
});
