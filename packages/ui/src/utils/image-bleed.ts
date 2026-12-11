import { loadImage } from "./load-image";

export type BleedColor = [red: number, green: number, blue: number];

export type BleedCell = [
	red: number,
	green: number,
	blue: number,
	alpha: number,
];

export const BLEED_CELLS = 12;
export const BLEED_PAD = 6;
export const BLEED_TILE_CELLS = BLEED_CELLS + BLEED_PAD * 2;
const BLEED_SAMPLE_SIZE = 48;
export const BLEED_LIGHTNESS = [0.4, 0.85] as const;

const BLEED_SOFTEN = 0.55;
const EMPTY_CELL: BleedCell = [0, 0, 0, 0];

const bleedCache = new Map<string, Promise<string | undefined>>();

const cellSpan = (index: number, size: number) => {
	const block = size / BLEED_CELLS;
	const strip = Math.max(1, Math.round(size / 24));

	if (index === 0) return [0, strip] as const;
	if (index === BLEED_CELLS - 1) return [size - strip, size] as const;

	return [index * block, (index + 1) * block] as const;
};

const averageCell = (
	data: Uint8ClampedArray,
	size: number,
	columns: readonly [number, number],
	rows: readonly [number, number],
): BleedCell => {
	let red = 0;
	let green = 0;
	let blue = 0;
	let weight = 0;

	for (let y = rows[0]; y < rows[1]; y++) {
		for (let x = columns[0]; x < columns[1]; x++) {
			const at = (y * size + x) * 4;
			const alpha = data[at + 3] / 255;

			red += data[at] * alpha;
			green += data[at + 1] * alpha;
			blue += data[at + 2] * alpha;
			weight += alpha;
		}
	}

	if (weight === 0) return EMPTY_CELL;

	const count = (columns[1] - columns[0]) * (rows[1] - rows[0]);

	return [red / weight, green / weight, blue / weight, weight / count];
};

export const bleedGrid = (data: Uint8ClampedArray, size: number) => {
	const grid: BleedCell[] = [];

	for (let row = 0; row < BLEED_CELLS; row++) {
		for (let column = 0; column < BLEED_CELLS; column++) {
			grid.push(
				averageCell(data, size, cellSpan(column, size), cellSpan(row, size)),
			);
		}
	}

	return grid;
};

const toLinear = (channel: number) => {
	const value = channel / 255;

	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};

const fromLinear = (value: number) => {
	const clamped = Math.min(1, Math.max(0, value));

	return (
		255 *
		(clamped <= 0.0031308
			? 12.92 * clamped
			: 1.055 * clamped ** (1 / 2.4) - 0.055)
	);
};

const toOklab = (color: BleedColor): BleedColor => {
	const [red, green, blue] = color.map(toLinear) as BleedColor;

	const l = Math.cbrt(
		0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue,
	);

	const m = Math.cbrt(
		0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue,
	);

	const s = Math.cbrt(
		0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue,
	);

	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
};

const fromOklab = (lab: BleedColor): BleedColor => {
	const [lightness, a, b] = lab;
	const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;

	return [
		fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
		fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
		fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
	];
};

export const oklabLightness = (color: BleedColor) => {
	return toOklab(color)[0];
};

const clampLightness = (color: BleedColor): BleedColor => {
	const lab = toOklab(color);

	lab[0] = Math.min(BLEED_LIGHTNESS[1], Math.max(BLEED_LIGHTNESS[0], lab[0]));

	return fromOklab(lab);
};

const mix = <T extends number[]>(from: T, to: T, amount: number) => {
	return from.map((value, index) => {
		return value + ((to[index] ?? value) - value) * amount;
	}) as T;
};

const rightEdge = (grid: readonly BleedCell[]): BleedCell => {
	let red = 0;
	let green = 0;
	let blue = 0;
	let weight = 0;

	for (let row = 0; row < BLEED_CELLS; row++) {
		const cell = grid[row * BLEED_CELLS + BLEED_CELLS - 1] ?? EMPTY_CELL;

		red += cell[0] * cell[3];
		green += cell[1] * cell[3];
		blue += cell[2] * cell[3];
		weight += cell[3];
	}

	if (weight === 0) return EMPTY_CELL;

	return [red / weight, green / weight, blue / weight, weight / BLEED_CELLS];
};

const bleedPast = (cell: BleedCell, edge: BleedCell, reach: number) => {
	const softened = mix(cell, edge, reach * BLEED_SOFTEN);
	const color: BleedColor = [softened[0], softened[1], softened[2]];
	const lifted = mix(color, clampLightness(color), reach);

	return [...lifted, softened[3]] as BleedCell;
};

export const bleedTile = (grid: readonly BleedCell[]) => {
	const side = BLEED_TILE_CELLS;
	const pixels = new Uint8ClampedArray(side * side * 4);
	const edge = rightEdge(grid);

	const cellAt = (column: number, row: number) => {
		const x = Math.min(BLEED_CELLS - 1, Math.max(0, column));
		const y = Math.min(BLEED_CELLS - 1, Math.max(0, row));

		return grid[y * BLEED_CELLS + x] ?? EMPTY_CELL;
	};

	for (let y = 0; y < side; y++) {
		for (let x = 0; x < side; x++) {
			const cell = cellAt(x - BLEED_PAD, y - BLEED_PAD);
			const reach = (x - (BLEED_PAD + BLEED_CELLS - 1)) / BLEED_PAD;
			const color = reach > 0 ? bleedPast(cell, edge, reach) : cell;

			pixels.set(
				[color[0], color[1], color[2], color[3] * 255],
				(y * side + x) * 4,
			);
		}
	}

	return pixels;
};

const renderBleed = (image: HTMLImageElement) => {
	const size = BLEED_SAMPLE_SIZE;
	const sample = document.createElement("canvas");

	sample.width = size;
	sample.height = size;

	const context = sample.getContext("2d", { willReadFrequently: true });

	if (!context) return undefined;

	context.drawImage(image, 0, 0, size, size);

	const { data } = context.getImageData(0, 0, size, size);
	const side = BLEED_TILE_CELLS;
	const tile = document.createElement("canvas");

	tile.width = side;
	tile.height = side;

	const tileContext = tile.getContext("2d");

	if (!tileContext) return undefined;

	tileContext.putImageData(
		new ImageData(bleedTile(bleedGrid(data, size)), side, side),
		0,
		0,
	);

	return tile.toDataURL("image/png");
};

export const getImageBleed = (url: string): Promise<string | undefined> => {
	const cached = bleedCache.get(url);

	if (cached) return cached;

	const pending = loadImage(url).then((image) => {
		if (!image) return undefined;

		try {
			return renderBleed(image);
		} catch {
			return undefined;
		}
	});

	bleedCache.set(url, pending);

	return pending;
};
