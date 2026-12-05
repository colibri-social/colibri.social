import { clamp } from "../Lightbox/lightbox-geometry";
import { LIGHTBOX_ZOOM, MAX_ZOOM } from "../Lightbox/lightbox-zoom";

export type ViewerPoint = { x: number; y: number };

export type ViewerSize = { width: number; height: number };

export type ViewerTransform = { zoom: number; pan: ViewerPoint };

export type PinchFrame = { distance: number; center: ViewerPoint };

export const IDENTITY_TRANSFORM: ViewerTransform = {
	zoom: 1,
	pan: { x: 0, y: 0 },
};

export const clampViewerPan = (
	pan: ViewerPoint,
	zoom: number,
	viewport: ViewerSize,
): ViewerPoint => {
	const boundX = (viewport.width * (zoom - 1)) / 2;
	const boundY = (viewport.height * (zoom - 1)) / 2;

	return {
		x: clamp(pan.x, -boundX, boundX),
		y: clamp(pan.y, -boundY, boundY),
	};
};

const fromCenter = (point: ViewerPoint, viewport: ViewerSize) => {
	return {
		x: point.x - viewport.width / 2,
		y: point.y - viewport.height / 2,
	};
};

export const pinchTransform = (
	start: ViewerTransform,
	from: PinchFrame,
	to: PinchFrame,
	viewport: ViewerSize,
): ViewerTransform => {
	const ratio = from.distance > 0 ? to.distance / from.distance : 1;
	const zoom = clamp(start.zoom * ratio, 1, MAX_ZOOM);
	const scale = zoom / start.zoom;
	const origin = fromCenter(from.center, viewport);
	const target = fromCenter(to.center, viewport);

	const pan = {
		x: target.x - (origin.x - start.pan.x) * scale,
		y: target.y - (origin.y - start.pan.y) * scale,
	};

	return { zoom, pan: clampViewerPan(pan, zoom, viewport) };
};

export const toggleViewerZoom = (
	current: ViewerTransform,
	point: ViewerPoint,
	viewport: ViewerSize,
): ViewerTransform => {
	if (current.zoom > 1) return IDENTITY_TRANSFORM;

	const offset = fromCenter(point, viewport);

	const pan = {
		x: offset.x * (1 - LIGHTBOX_ZOOM),
		y: offset.y * (1 - LIGHTBOX_ZOOM),
	};

	return {
		zoom: LIGHTBOX_ZOOM,
		pan: clampViewerPan(pan, LIGHTBOX_ZOOM, viewport),
	};
};

export const pinchFrame = (a: ViewerPoint, b: ViewerPoint): PinchFrame => {
	return {
		distance: Math.hypot(b.x - a.x, b.y - a.y),
		center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
	};
};
