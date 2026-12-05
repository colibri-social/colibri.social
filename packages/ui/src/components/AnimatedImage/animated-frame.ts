const MAX_FRAME_EDGE = 2048;

const pixelRatio = () => {
	return typeof devicePixelRatio === "number"
		? Math.max(1, devicePixelRatio)
		: 1;
};

const FRAME_CACHE_LIMIT = 64;
const frameCache = new Map<string, HTMLCanvasElement>();
const cachedKeys = new WeakMap<HTMLCanvasElement, string>();

const frameKey = (image: HTMLImageElement, frameSize?: number) => {
	return `${image.src}|${frameSize ?? 0}|${pixelRatio()}`;
};

const rememberFrame = (key: string, canvas: HTMLCanvasElement) => {
	if (frameCache.size >= FRAME_CACHE_LIMIT) {
		const oldest = frameCache.keys().next().value;

		if (oldest !== undefined) frameCache.delete(oldest);
	}

	frameCache.set(key, canvas);
	cachedKeys.set(canvas, key);
};

const forgetFrame = (canvas: HTMLCanvasElement) => {
	const key = cachedKeys.get(canvas);

	if (key === undefined) return;

	cachedKeys.delete(canvas);

	if (frameCache.get(key) === canvas) frameCache.delete(key);
};

const frameContext = (canvas: HTMLCanvasElement) => {
	const found = canvas.getContext("2d");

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

	if (cached === canvas) return;

	forgetFrame(canvas);

	if (cached) {
		canvas.width = cached.width;
		canvas.height = cached.height;
		canvas.getContext("2d")?.drawImage(cached, 0, 0);

		return;
	}

	paintFrame(canvas, image, frameSize);
	rememberFrame(key, canvas);
};
