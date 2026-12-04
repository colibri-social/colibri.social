export type Rect = { left: number; top: number; width: number; height: number };

export const SLIDE_GAP = 24;

export const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

const lerp = (from: number, to: number, t: number) => {
	return from + (to - from) * t;
};

export const lerpRect = (from: Rect, to: Rect, t: number): Rect => {
	return {
		left: lerp(from.left, to.left, t),
		top: lerp(from.top, to.top, t),
		width: lerp(from.width, to.width, t),
		height: lerp(from.height, to.height, t),
	};
};

export const toRect = (rect: DOMRect): Rect => {
	return {
		left: rect.left,
		top: rect.top,
		width: rect.width,
		height: rect.height,
	};
};

export const isOnScreen = (rect: Rect, width: number, height: number) => {
	return (
		rect.width > 0 &&
		rect.height > 0 &&
		rect.left + rect.width > 0 &&
		rect.top + rect.height > 0 &&
		rect.left < width &&
		rect.top < height
	);
};
