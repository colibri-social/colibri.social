import { fitWithin } from "../../../../data/optimize/rules";

const SERVABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"image/avif",
]);

export const IMAGE_PREVIEW = /^image\//;
const JPEG_QUALITY = 0.9;
const MAX_THUMBNAIL_EDGE = 640;
const THUMBNAIL_TIMEOUT_MS = 10_000;
const FIRST_FRAME_FRAGMENT = "#t=0.001";

export const needsReencode = (file: File) => {
	return IMAGE_PREVIEW.test(file.type) && !SERVABLE_IMAGE_TYPES.has(file.type);
};

const jpegName = (name: string) => {
	const dot = name.lastIndexOf(".");

	return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
};

const decodeImage = async (file: File) => {
	const source = URL.createObjectURL(file);

	try {
		const image = new Image();

		image.src = source;
		await image.decode();

		return image;
	} finally {
		URL.revokeObjectURL(source);
	}
};

export const reencodeAsJpeg = async (file: File): Promise<File> => {
	const image = await decodeImage(file);
	const width = image.naturalWidth;
	const height = image.naturalHeight;

	if (!width || !height) throw new Error("image has no size");

	const canvas = document.createElement("canvas");

	canvas.width = width;
	canvas.height = height;

	const context = canvas.getContext("2d");

	if (!context) throw new Error("canvas is unavailable");

	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, width, height);
	context.drawImage(image, 0, 0);

	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
	);

	if (!blob) throw new Error("image could not be encoded");

	return new File([blob], jpegName(file.name), {
		type: "image/jpeg",
		lastModified: file.lastModified,
	});
};

export const asPlainFile = (file: File) => {
	return new File([file], file.name, {
		type: "application/octet-stream",
		lastModified: file.lastModified,
	});
};

const drawThumbnail = (video: HTMLVideoElement) => {
	const { width, height } = fitWithin(
		{ width: video.videoWidth, height: video.videoHeight },
		MAX_THUMBNAIL_EDGE,
	);

	const canvas = document.createElement("canvas");

	canvas.width = width;
	canvas.height = height;

	const context = canvas.getContext("2d");

	if (!context) throw new Error("canvas is unavailable");

	context.drawImage(video, 0, 0, width, height);

	return new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
	);
};

const firstFrame = (video: HTMLVideoElement, source: string) => {
	return new Promise<boolean>((resolve) => {
		const settle = (ready: boolean) => {
			clearTimeout(timer);
			video.onloadeddata = null;
			video.onseeked = null;
			video.onerror = null;
			resolve(ready);
		};

		const check = () => {
			if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;

			settle(video.videoWidth > 0);
		};

		const timer = setTimeout(() => settle(false), THUMBNAIL_TIMEOUT_MS);

		video.onloadeddata = check;
		video.onseeked = check;
		video.onerror = () => settle(false);
		video.src = `${source}${FIRST_FRAME_FRAGMENT}`;
	});
};

export const videoThumbnail = async (
	file: File,
): Promise<string | undefined> => {
	const source = URL.createObjectURL(file);
	const video = document.createElement("video");

	video.muted = true;
	video.playsInline = true;
	video.preload = "auto";

	try {
		if (!(await firstFrame(video, source))) return undefined;

		const blob = await drawThumbnail(video);

		return blob ? URL.createObjectURL(blob) : undefined;
	} catch {
		return undefined;
	} finally {
		video.removeAttribute("src");
		video.load();
		URL.revokeObjectURL(source);
	}
};
