import encodeWebp from "@jsquash/webp/encode";
import {
	encodesLossless,
	fitWithin,
	keepsImageAsIs,
	MAX_IMAGE_EDGE,
	prefersOriginalImage,
	renamed,
	WEBP_QUALITY,
} from "./rules";
import { parseImage } from "./strip";

const fileOf = (bytes: BlobPart, name: string, type: string, from: File) => {
	return new File([bytes], name, { type, lastModified: from.lastModified });
};

const drawScaled = (bitmap: ImageBitmap) => {
	const target = fitWithin(
		{ width: bitmap.width, height: bitmap.height },
		MAX_IMAGE_EDGE,
	);

	const canvas = new OffscreenCanvas(target.width, target.height);
	const context = canvas.getContext("2d");

	if (!context) throw new Error("canvas is unavailable");

	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = "high";
	context.drawImage(bitmap, 0, 0, target.width, target.height);

	return context.getImageData(0, 0, target.width, target.height);
};

export const optimizeImage = async (file: File): Promise<File> => {
	const bytes = new Uint8Array(await file.arrayBuffer());
	const parsed = parseImage(bytes, file.type);

	const keepStripped = () => {
		return parsed
			? fileOf(parsed.stripped as BlobPart, file.name, file.type, file)
			: undefined;
	};

	if (parsed?.traits.animated && !parsed.traits.rotated) {
		return keepStripped() ?? file;
	}

	const bitmap = await createImageBitmap(file);

	try {
		const size = { width: bitmap.width, height: bitmap.height };

		const asIs =
			parsed && keepsImageAsIs({ type: file.type, ...parsed.traits, size });

		if (asIs) return keepStripped() ?? file;

		const encoded = await encodeWebp(
			drawScaled(bitmap),
			encodesLossless({ type: file.type, size })
				? { lossless: 1, quality: 100 }
				: { quality: WEBP_QUALITY },
		);

		const original =
			parsed &&
			prefersOriginalImage({
				type: file.type,
				rotated: parsed.traits.rotated,
				originalBytes: parsed.stripped.length,
				encodedBytes: encoded.byteLength,
			});

		if (original) return keepStripped() ?? file;

		return fileOf(encoded, renamed(file.name, "webp"), "image/webp", file);
	} finally {
		bitmap.close();
	}
};
