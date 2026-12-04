export type ImageTarget = { src: string; name?: string };

export type MediaTarget = { src: string; name?: string; mimeType?: string };

export type MediaGroup = "image" | "gif" | "video" | "audio" | "file";

const EXTENSIONS: Record<string, string> = {
	"image/png": "png",
	"image/jpeg": "jpg",
	"image/gif": "gif",
	"image/webp": "webp",
	"image/avif": "avif",
	"video/mp4": "mp4",
	"video/webm": "webm",
	"video/quicktime": "mov",
	"audio/mpeg": "mp3",
	"audio/mp4": "m4a",
	"audio/aac": "aac",
	"audio/ogg": "ogg",
	"audio/wav": "wav",
	"audio/flac": "flac",
	"application/pdf": "pdf",
	"application/zip": "zip",
	"text/plain": "txt",
};

export const NOUNS: Record<MediaGroup, string> = {
	image: "image",
	gif: "GIF",
	video: "video",
	audio: "audio file",
	file: "file",
};

export const ANDROID_FOLDERS: Record<MediaGroup, string> = {
	image: "Pictures",
	gif: "Pictures",
	video: "Movies",
	audio: "Music",
	file: "Downloads",
};

export const groupOf = (type: string | undefined): MediaGroup => {
	const normalized = type?.toLowerCase() ?? "";

	if (normalized === "image/gif") return "gif";
	if (normalized.startsWith("image/")) return "image";
	if (normalized.startsWith("video/")) return "video";
	if (normalized.startsWith("audio/")) return "audio";

	return "file";
};

export const isAndroid = () => {
	return (
		typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent)
	);
};

export const webUrlOf = (src: string) => {
	try {
		const url = new URL(src, location.href);

		return url.protocol === "https:" || url.protocol === "http:"
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
};

const HAS_EXTENSION = /\.[a-z0-9]{2,5}$/i;

const nameFromUrl = (src: string) => {
	try {
		const segment = new URL(src, location.href).pathname
			.split("/")
			.filter(Boolean)
			.at(-1);

		return segment && HAS_EXTENSION.test(segment)
			? decodeURIComponent(segment)
			: undefined;
	} catch {
		return undefined;
	}
};

export const mediaFileName = (
	target: MediaTarget,
	type: string | undefined,
) => {
	const extension = EXTENSIONS[type ?? ""];
	const named = target.name?.trim();

	if (named) {
		return HAS_EXTENSION.test(named) || !extension
			? named
			: `${named}.${extension}`;
	}

	const fromUrl = nameFromUrl(target.src);

	if (fromUrl) return fromUrl;

	const base = `${groupOf(type)}-${Date.now()}`;

	return extension ? `${base}.${extension}` : base;
};

export const nativeFileName = (target: MediaTarget) => {
	if (target.name?.trim() || target.mimeType) {
		return mediaFileName(target, target.mimeType);
	}

	return nameFromUrl(target.src);
};
