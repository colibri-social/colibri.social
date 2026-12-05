import { describe, expect, it } from "vitest";
import { MAX_ZOOM } from "../Lightbox/lightbox-zoom";
import {
	clampViewerPan,
	IDENTITY_TRANSFORM,
	pinchFrame,
	pinchTransform,
	toggleViewerZoom,
} from "./screen-share-viewer-zoom";

const viewport = { width: 400, height: 800 };

describe("clampViewerPan", () => {
	it("keeps the stream centered at its fitted size", () => {
		const pan = clampViewerPan({ x: 50, y: -50 }, 1, viewport);

		expect(Math.abs(pan.x)).toBe(0);
		expect(Math.abs(pan.y)).toBe(0);
	});

	it("stops panning at the edge of the zoomed stream", () => {
		expect(clampViewerPan({ x: 1000, y: -1000 }, 2, viewport)).toEqual({
			x: 200,
			y: -400,
		});
	});
});

describe("pinchTransform", () => {
	it("zooms by the ratio the fingers spread apart", () => {
		const from = pinchFrame({ x: 150, y: 400 }, { x: 250, y: 400 });
		const to = pinchFrame({ x: 100, y: 400 }, { x: 300, y: 400 });

		const next = pinchTransform(IDENTITY_TRANSFORM, from, to, viewport);

		expect(next.zoom).toBe(2);
		expect(next.pan).toEqual({ x: 0, y: 0 });
	});

	it("keeps the point under the fingers in place", () => {
		const from = pinchFrame({ x: 50, y: 100 }, { x: 150, y: 100 });
		const to = pinchFrame({ x: 0, y: 100 }, { x: 200, y: 100 });

		const next = pinchTransform(IDENTITY_TRANSFORM, from, to, viewport);

		expect(next.pan).toEqual({ x: 100, y: 300 });
	});

	it("never zooms out past the fitted size or in past the cap", () => {
		const from = pinchFrame({ x: 100, y: 400 }, { x: 300, y: 400 });
		const pinched = pinchFrame({ x: 190, y: 400 }, { x: 210, y: 400 });
		const spread = pinchFrame({ x: 0, y: 400 }, { x: 4000, y: 400 });

		expect(
			pinchTransform(IDENTITY_TRANSFORM, from, pinched, viewport).zoom,
		).toBe(1);

		expect(
			pinchTransform(IDENTITY_TRANSFORM, from, spread, viewport).zoom,
		).toBe(MAX_ZOOM);
	});
});

describe("toggleViewerZoom", () => {
	it("zooms in around the tapped point", () => {
		const next = toggleViewerZoom(
			IDENTITY_TRANSFORM,
			{ x: 200, y: 400 },
			viewport,
		);

		expect(next.zoom).toBeGreaterThan(1);
		expect(Math.abs(next.pan.x)).toBe(0);
		expect(Math.abs(next.pan.y)).toBe(0);
	});

	it("returns to the fitted size when already zoomed", () => {
		const zoomed = { zoom: 2, pan: { x: 40, y: 40 } };

		expect(toggleViewerZoom(zoomed, { x: 10, y: 10 }, viewport)).toEqual(
			IDENTITY_TRANSFORM,
		);
	});
});
