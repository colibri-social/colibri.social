export type Size = { width: number; height: number };

export const MAX_IMAGE_EDGE = 4096;
export const LOSSLESS_IMAGE_EDGE = 512;
export const MAX_VIDEO_EDGE = 1920;
export const WEBP_QUALITY = 82;
export const PASSTHROUGH_VIDEO_BITRATE = 6_000_000;

const OPTIMIZABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"image/avif",
	"image/bmp",
]);

const STRIPPABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
	"image/png",
	"image/gif",
	"image/webp",
	"image/avif",
]);

const LOSSLESS_IMAGE_TYPES: ReadonlySet<string> = new Set([
	"image/png",
	"image/gif",
	"image/bmp",
]);

const PLAYABLE_VIDEO_CODECS: ReadonlySet<string> = new Set(["vp9", "av1"]);

const isOptimizableImage = (type: string) => {
	return OPTIMIZABLE_IMAGE_TYPES.has(type);
};

export const isStrippableImage = (type: string) => {
	return STRIPPABLE_IMAGE_TYPES.has(type);
};

export const isOptimizableVideo = (type: string) => {
	return type.startsWith("video/");
};

export const isOptimizable = (type: string) => {
	return isOptimizableImage(type) || isOptimizableVideo(type);
};

export const fitWithin = (size: Size, edge: number): Size => {
	const longest = Math.max(size.width, size.height);

	if (longest <= edge) return size;

	const scale = edge / longest;

	return {
		width: Math.max(1, Math.round(size.width * scale)),
		height: Math.max(1, Math.round(size.height * scale)),
	};
};

const withinEdge = (size: Size, edge: number) => {
	return Math.max(size.width, size.height) <= edge;
};

export const renamed = (name: string, extension: string) => {
	const dot = name.lastIndexOf(".");
	const base = dot > 0 ? name.slice(0, dot) : name;

	return `${base || "attachment"}.${extension}`;
};

export const keepsImageAsIs = (input: {
	type: string;
	animated: boolean;
	rotated: boolean;
	size: Size;
}) => {
	if (!isStrippableImage(input.type) || input.rotated) return false;

	if (input.animated) return true;

	return input.type === "image/webp" && withinEdge(input.size, MAX_IMAGE_EDGE);
};

export const encodesLossless = (input: { type: string; size: Size }) => {
	return (
		LOSSLESS_IMAGE_TYPES.has(input.type) &&
		withinEdge(input.size, LOSSLESS_IMAGE_EDGE)
	);
};

export const prefersOriginalImage = (input: {
	type: string;
	rotated: boolean;
	originalBytes: number;
	encodedBytes: number;
}) => {
	return (
		isStrippableImage(input.type) &&
		!input.rotated &&
		input.encodedBytes >= input.originalBytes
	);
};

export const keepsVideoCodec = (input: {
	codec: string | null;
	size: Size;
	bitrate: number;
}) => {
	return (
		input.codec !== null &&
		PLAYABLE_VIDEO_CODECS.has(input.codec) &&
		withinEdge(input.size, MAX_VIDEO_EDGE) &&
		input.bitrate > 0 &&
		input.bitrate <= PASSTHROUGH_VIDEO_BITRATE
	);
};

export type VideoTarget = {
	container: "webm" | "mp4";
	video: "vp9" | "avc";
	audio: "opus" | "aac";
};

export const videoTarget = (encodable: {
	vp9: boolean;
	opus: boolean;
	aac: boolean;
}): VideoTarget => {
	if (encodable.vp9) return { container: "webm", video: "vp9", audio: "opus" };

	return {
		container: "mp4",
		video: "avc",
		audio: encodable.aac || !encodable.opus ? "aac" : "opus",
	};
};
