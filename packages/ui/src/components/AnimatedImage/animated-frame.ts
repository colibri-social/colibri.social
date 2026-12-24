const MAX_FRAME_EDGE = 2048;

const pixelRatio = () => {
	return typeof devicePixelRatio === "number"
		? Math.max(1, devicePixelRatio)
		: 1;
};

const softwareContext = (canvas: HTMLCanvasElement) => {
	return canvas.getContext("2d", { willReadFrequently: true });
};

const FRAME_CACHE_PIXELS = 4096 * 4096;
const frameCache = new Map<string, HTMLCanvasElement>();
let cachedPixels = 0;

const frameKey = (image: HTMLImageElement, frameSize?: number) => {
	return `${image.src}|${frameSize ?? 0}|${pixelRatio()}`;
};

const pixelsOf = (canvas: HTMLCanvasElement) => {
	return canvas.width * canvas.height;
};

const evictOldest = () => {
	const oldest = frameCache.keys().next().value;

	if (oldest === undefined) return;

	const evicted = frameCache.get(oldest);

	frameCache.delete(oldest);

	if (!evicted) return;

	cachedPixels -= pixelsOf(evicted);
	evicted.width = 0;
	evicted.height = 0;
};

const rememberFrame = (key: string, source: HTMLCanvasElement) => {
	const copy = document.createElement("canvas");

	copy.width = source.width;
	copy.height = source.height;
	softwareContext(copy)?.drawImage(source, 0, 0);

	while (
		frameCache.size > 0 &&
		cachedPixels + pixelsOf(copy) > FRAME_CACHE_PIXELS
	) {
		evictOldest();
	}

	frameCache.set(key, copy);
	cachedPixels += pixelsOf(copy);
};

const frameContext = (canvas: HTMLCanvasElement) => {
	const found = softwareContext(canvas);

	if (found) found.imageSmoothingQuality = "high";

	return found;
};

const paintFrame = (
	canvas: HTMLCanvasElement,
	image: HTMLImageElement,
	frameSize?: number,
) => {
	const width = Math.max(image.naturalWidth, 1);
	const height = Math.max(image.naturalHeight, 1);

	if (frameSize) {
		const side = Math.min(width, height);

		const edge = Math.max(
			1,
			Math.round(Math.min(side, frameSize * pixelRatio(), MAX_FRAME_EDGE)),
		);

		canvas.width = edge;
		canvas.height = edge;

		frameContext(canvas)?.drawImage(
			image,
			(width - side) / 2,
			(height - side) / 2,
			side,
			side,
			0,
			0,
			edge,
			edge,
		);

		return;
	}

	const scale = Math.min(1, MAX_FRAME_EDGE / Math.max(width, height));

	canvas.width = Math.max(1, Math.round(width * scale));
	canvas.height = Math.max(1, Math.round(height * scale));
	frameContext(canvas)?.drawImage(image, 0, 0, canvas.width, canvas.height);
};

export const drawFrame = (
	canvas: HTMLCanvasElement,
	image: HTMLImageElement,
	frameSize?: number,
) => {
	const key = frameKey(image, frameSize);
	const cached = frameCache.get(key);

	if (cached) {
		frameCache.delete(key);
		frameCache.set(key, cached);
		canvas.width = cached.width;
		canvas.height = cached.height;
		softwareContext(canvas)?.drawImage(cached, 0, 0);

		return;
	}

	paintFrame(canvas, image, frameSize);
	rememberFrame(key, canvas);
};
