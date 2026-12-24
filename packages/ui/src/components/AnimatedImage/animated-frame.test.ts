import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawFrame } from "./animated-frame";

type FakeCanvas = {
	width: number;
	height: number;
	sources: unknown[];
	contexts: unknown[][];
	getContext: (...request: unknown[]) => {
		imageSmoothingQuality: string;
		drawImage: (source: unknown) => void;
	};
};

const created: FakeCanvas[] = [];

const fakeCanvas = (): FakeCanvas => {
	const canvas: FakeCanvas = {
		width: 0,
		height: 0,
		sources: [],
		contexts: [],
		getContext: (...request) => {
			canvas.contexts.push(request);

			return {
				imageSmoothingQuality: "low",
				drawImage: (source) => canvas.sources.push(source),
			};
		},
	};

	return canvas;
};

const fakeImage = (src: string, width: number, height: number) => {
	return {
		src,
		naturalWidth: width,
		naturalHeight: height,
	} as unknown as HTMLImageElement;
};

const asCanvas = (canvas: FakeCanvas) => {
	return canvas as unknown as HTMLCanvasElement;
};

beforeEach(() => {
	created.length = 0;

	vi.stubGlobal("document", {
		createElement: () => {
			const canvas = fakeCanvas();

			created.push(canvas);

			return canvas;
		},
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("drawFrame", () => {
	it("caches a detached copy instead of the mounted canvas", () => {
		const image = fakeImage("https://example.test/copy.gif", 64, 32);
		const first = fakeCanvas();
		const second = fakeCanvas();

		drawFrame(asCanvas(first), image);
		drawFrame(asCanvas(second), image);

		expect(created).toHaveLength(1);
		expect(created[0]).not.toBe(first);
		expect(created[0].sources).toEqual([first]);
		expect(second.sources).toEqual([created[0]]);
		expect([second.width, second.height]).toEqual([64, 32]);
	});

	it("keeps every canvas in software", () => {
		const image = fakeImage("https://example.test/software.gif", 64, 32);
		const painted = fakeCanvas();
		const restored = fakeCanvas();
		const software = [["2d", { willReadFrequently: true }]];

		drawFrame(asCanvas(painted), image);
		drawFrame(asCanvas(restored), image);

		expect(painted.contexts).toEqual(software);
		expect(created[0].contexts).toEqual(software);
		expect(restored.contexts).toEqual(software);
	});

	it("frees the oldest copies once the pixel budget is spent", () => {
		const large = (name: string) => {
			return fakeImage(`https://example.test/${name}.gif`, 2048, 2048);
		};

		for (const name of ["a", "b", "c", "d", "e"]) {
			drawFrame(asCanvas(fakeCanvas()), large(name));
		}

		expect(created).toHaveLength(5);
		expect([created[0].width, created[0].height]).toEqual([0, 0]);
		expect(created[1].width).toBe(2048);
		expect(created[4].width).toBe(2048);
	});
});
