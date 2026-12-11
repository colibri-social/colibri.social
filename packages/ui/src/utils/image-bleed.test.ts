import { describe, expect, it } from "vitest";
import {
	BLEED_CELLS,
	BLEED_LIGHTNESS,
	BLEED_PAD,
	BLEED_TILE_CELLS,
	type BleedCell,
	bleedGrid,
	bleedTile,
	oklabLightness,
} from "./image-bleed";

const SIZE = 48;

type Rgba = [number, number, number, number];

const paint = (pick: (x: number, y: number) => Rgba) => {
	const data = new Uint8ClampedArray(SIZE * SIZE * 4);

	for (let y = 0; y < SIZE; y++) {
		for (let x = 0; x < SIZE; x++) data.set(pick(x, y), (y * SIZE + x) * 4);
	}

	return data;
};

const cell = (grid: BleedCell[], column: number, row: number) => {
	return grid[row * BLEED_CELLS + column] as BleedCell;
};

const pixel = (tile: Uint8ClampedArray, x: number, y: number) => {
	const at = (y * BLEED_TILE_CELLS + x) * 4;

	return Array.from(tile.slice(at, at + 4));
};

describe("bleedGrid", () => {
	it("returns the solid color in every cell", () => {
		const grid = bleedGrid(
			paint(() => [200, 40, 90, 255]),
			SIZE,
		);

		expect(grid).toHaveLength(BLEED_CELLS * BLEED_CELLS);

		for (const value of grid) {
			expect(value[0]).toBeCloseTo(200);
			expect(value[1]).toBeCloseTo(40);
			expect(value[2]).toBeCloseTo(90);
			expect(value[3]).toBeCloseTo(1);
		}
	});

	it("takes border cells from the outermost pixels only", () => {
		const grid = bleedGrid(
			paint((x) => (x < 2 ? [255, 0, 0, 255] : [0, 0, 255, 255])),
			SIZE,
		);

		expect(cell(grid, 0, 5).slice(0, 3)).toEqual([255, 0, 0]);
		expect(cell(grid, 1, 5).slice(0, 3)).toEqual([0, 0, 255]);
	});

	it("keeps each side's own color", () => {
		const grid = bleedGrid(
			paint((_, y) => (y < SIZE / 2 ? [0, 0, 255, 255] : [255, 0, 0, 255])),
			SIZE,
		);

		expect(cell(grid, 6, 0).slice(0, 3)).toEqual([0, 0, 255]);
		expect(cell(grid, 6, BLEED_CELLS - 1).slice(0, 3)).toEqual([255, 0, 0]);
	});

	it("weights color by alpha and keeps coverage", () => {
		const grid = bleedGrid(
			paint((x) => (x % 2 === 0 ? [255, 255, 255, 255] : [0, 0, 0, 0])),
			SIZE,
		);

		const middle = cell(grid, 5, 5);

		expect(middle.slice(0, 3)).toEqual([255, 255, 255]);
		expect(middle[3]).toBeCloseTo(0.5);
	});

	it("reads a fully transparent image as empty cells", () => {
		const grid = bleedGrid(
			paint(() => [10, 20, 30, 0]),
			SIZE,
		);

		expect(cell(grid, 3, 3)).toEqual([0, 0, 0, 0]);
	});
});

describe("bleedTile", () => {
	it("repeats the edge colors past the image on the left and top", () => {
		const grid = bleedGrid(
			paint((_, y) => (y < SIZE / 2 ? [0, 120, 255, 255] : [255, 80, 0, 255])),
			SIZE,
		);

		const tile = bleedTile(grid);

		expect(pixel(tile, 0, 0)).toEqual([0, 120, 255, 255]);
		expect(pixel(tile, 0, BLEED_TILE_CELLS - 1)).toEqual([255, 80, 0, 255]);
		expect(pixel(tile, BLEED_PAD, BLEED_PAD)).toEqual([0, 120, 255, 255]);
	});

	it("keeps the ring exact and lifts dark colors toward the panel", () => {
		const tile = bleedTile(
			bleedGrid(
				paint(() => [20, 33, 61, 255]),
				SIZE,
			),
		);

		const ring = BLEED_PAD + BLEED_CELLS - 1;
		const [red, green, blue] = pixel(tile, BLEED_TILE_CELLS - 1, ring);

		expect(pixel(tile, ring, ring)).toEqual([20, 33, 61, 255]);

		expect(
			oklabLightness([red as number, green as number, blue as number]),
		).toBeCloseTo(BLEED_LIGHTNESS[0], 2);
	});

	it("softens rows toward the right edge average", () => {
		const tile = bleedTile(
			bleedGrid(
				paint((_, y) =>
					y < SIZE / 2 ? [40, 200, 120, 255] : [200, 40, 120, 255],
				),
				SIZE,
			),
		);

		const last = BLEED_TILE_CELLS - 1;
		const top = pixel(tile, last, 0);
		const bottom = pixel(tile, last, last);

		expect(Math.abs((top[0] as number) - (bottom[0] as number))).toBeLessThan(
			160 * 0.5,
		);
	});

	it("keeps transparency so the icon backdrop shows through", () => {
		const tile = bleedTile(
			bleedGrid(
				paint(() => [0, 0, 0, 0]),
				SIZE,
			),
		);

		expect(pixel(tile, 0, 0)[3]).toBe(0);
		expect(pixel(tile, BLEED_TILE_CELLS - 1, 0)[3]).toBe(0);
	});
});
