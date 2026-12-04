const SERVABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"image/avif",
]);

export const IMAGE_PREVIEW = /^image\//;
const JPEG_QUALITY = 0.9;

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

export const videoThumbnail = (file: File) => {
	return new Promise<string | undefined>((resolve) => {
		const source = URL.createObjectURL(file);
		const video = document.createElement("video");

		video.muted = true;
		video.playsInline = true;
		video.preload = "metadata";

		const done = (value: string | undefined) => {
			URL.revokeObjectURL(source);
			resolve(value);
		};

		video.onloadeddata = () => {
			const canvas = document.createElement("canvas");

			canvas.width = video.videoWidth;
			canvas.height = video.videoHeight;

			const context = canvas.getContext("2d");

			if (!context || !canvas.width) {
				done(undefined);

				return;
			}

			context.drawImage(video, 0, 0);

			canvas.toBlob((blob) =>
				done(blob ? URL.createObjectURL(blob) : undefined),
			);
		};

		video.onerror = () => done(undefined);
		video.src = source;
	});
};
