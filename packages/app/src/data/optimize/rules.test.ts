import { describe, expect, it } from "vitest";
import {
	encodesLossless,
	fitWithin,
	isOptimizable,
	keepsImageAsIs,
	keepsVideoCodec,
	LOSSLESS_IMAGE_EDGE,
	MAX_IMAGE_EDGE,
	MAX_VIDEO_EDGE,
	PASSTHROUGH_VIDEO_BITRATE,
	prefersOriginalImage,
	renamed,
	videoTarget,
} from "./rules";

describe("fitWithin", () => {
	it("scales the long edge down and keeps the aspect ratio", () => {
		expect(fitWithin({ width: 4000, height: 3000 }, 2560)).toEqual({
			width: 2560,
			height: 1920,
		});

		expect(fitWithin({ width: 1080, height: 1920 }, 1280)).toEqual({
			width: 720,
			height: 1280,
		});
	});

	it("leaves a size within the bound alone", () => {
		expect(fitWithin({ width: 800, height: 600 }, 2560)).toEqual({
			width: 800,
			height: 600,
		});
	});
});

describe("isOptimizable", () => {
	it("covers photos and videos and skips documents and SVG", () => {
		expect(isOptimizable("image/jpeg")).toBe(true);
		expect(isOptimizable("video/quicktime")).toBe(true);
		expect(isOptimizable("image/svg+xml")).toBe(false);
		expect(isOptimizable("application/pdf")).toBe(false);
	});
});

describe("renamed", () => {
	it("swaps the extension", () => {
		expect(renamed("IMG_0001.HEIC.jpg", "webp")).toBe("IMG_0001.HEIC.webp");
		expect(renamed("clip", "webm")).toBe("clip.webm");
		expect(renamed(".hidden", "webp")).toBe(".hidden.webp");
	});
});

describe("keepsImageAsIs", () => {
	const small = { width: 800, height: 600 };
	const large = { width: MAX_IMAGE_EDGE + 1, height: 600 };

	it("keeps animated images and small WebP", () => {
		const base = { animated: false, rotated: false, size: small };

		expect(keepsImageAsIs({ ...base, type: "image/gif", animated: true })).toBe(
			true,
		);

		expect(keepsImageAsIs({ ...base, type: "image/webp" })).toBe(true);
		expect(keepsImageAsIs({ ...base, type: "image/png" })).toBe(false);
		expect(keepsImageAsIs({ ...base, type: "image/jpeg" })).toBe(false);
	});

	it("re-encodes large or rotated images", () => {
		expect(
			keepsImageAsIs({
				type: "image/webp",
				animated: false,
				rotated: false,
				size: large,
			}),
		).toBe(false);

		expect(
			keepsImageAsIs({
				type: "image/png",
				animated: true,
				rotated: true,
				size: small,
			}),
		).toBe(false);
	});
});

describe("encodesLossless", () => {
	const small = { width: LOSSLESS_IMAGE_EDGE, height: LOSSLESS_IMAGE_EDGE };

	it("covers small PNG, GIF and BMP images", () => {
		expect(encodesLossless({ type: "image/png", size: small })).toBe(true);
		expect(encodesLossless({ type: "image/gif", size: small })).toBe(true);
		expect(encodesLossless({ type: "image/bmp", size: small })).toBe(true);
	});

	it("skips larger images and formats that are usually lossy", () => {
		const large = { width: 16, height: LOSSLESS_IMAGE_EDGE + 1 };

		expect(encodesLossless({ type: "image/png", size: large })).toBe(false);
		expect(encodesLossless({ type: "image/jpeg", size: small })).toBe(false);
		expect(encodesLossless({ type: "image/avif", size: small })).toBe(false);
		expect(encodesLossless({ type: "image/webp", size: small })).toBe(false);
	});
});

describe("prefersOriginalImage", () => {
	it("keeps a strippable original that beats the encode", () => {
		const base = { rotated: false, originalBytes: 100, encodedBytes: 120 };

		expect(prefersOriginalImage({ ...base, type: "image/png" })).toBe(true);
		expect(prefersOriginalImage({ ...base, type: "image/jpeg" })).toBe(false);

		expect(
			prefersOriginalImage({ ...base, type: "image/png", rotated: true }),
		).toBe(false);
	});
});

describe("keepsVideoCodec", () => {
	const size = { width: 1280, height: 720 };

	it("keeps VP9 and AV1 within the size and bitrate bounds", () => {
		expect(keepsVideoCodec({ codec: "vp9", size, bitrate: 2_000_000 })).toBe(
			true,
		);

		expect(keepsVideoCodec({ codec: "av1", size, bitrate: 2_000_000 })).toBe(
			true,
		);
	});

	it("transcodes other codecs, large frames and high bitrates", () => {
		expect(keepsVideoCodec({ codec: "avc", size, bitrate: 1_000_000 })).toBe(
			false,
		);

		expect(
			keepsVideoCodec({
				codec: "vp9",
				size: { width: MAX_VIDEO_EDGE + 2, height: 1080 },
				bitrate: 1_000_000,
			}),
		).toBe(false);

		expect(
			keepsVideoCodec({
				codec: "vp9",
				size,
				bitrate: PASSTHROUGH_VIDEO_BITRATE + 1,
			}),
		).toBe(false);

		expect(keepsVideoCodec({ codec: null, size, bitrate: 1 })).toBe(false);
	});
});

describe("videoTarget", () => {
	it("prefers VP9 and Opus in WebM", () => {
		expect(videoTarget({ vp9: true, opus: true, aac: true })).toEqual({
			container: "webm",
			video: "vp9",
			audio: "opus",
		});
	});

	it("falls back to H.264 in MP4 with AAC, or Opus when AAC is missing", () => {
		expect(videoTarget({ vp9: false, opus: true, aac: true })).toEqual({
			container: "mp4",
			video: "avc",
			audio: "aac",
		});

		expect(videoTarget({ vp9: false, opus: true, aac: false })).toEqual({
			container: "mp4",
			video: "avc",
			audio: "opus",
		});
	});
});
