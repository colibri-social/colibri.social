import {
	ALL_FORMATS,
	BlobSource,
	BufferTarget,
	CanvasSource,
	Input,
	Output,
	Quality,
	type VideoCodec,
	WebMOutputFormat,
} from "mediabunny";
import { describe, expect, it } from "vitest";
import { optimizeImage } from "./image";
import { optimizeMedia } from "./index";
import { MAX_IMAGE_EDGE, MAX_VIDEO_EDGE } from "./rules";
import { optimizeVideo } from "./video";

const avifFile = (base64: string) => {
	const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

	return new File([bytes], "clip.avif", { type: "image/avif" });
};

const ANIMATED_AVIF =
	"AAAALGZ0eXBhdmlzAAAAAGF2aXNhdmlmbXNmMWlzbzhtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAA/sAAAFjAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAALObW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAAlgAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAlp0cmFrAAAAaHRraGQBAAADAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAf/////////8AAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAEAAAABAAAAAAAAkZWR0cwAAABxlbHN0AAAAAQAAAAEAAAJYAAAAAAABAAAAAAHGbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAGABVxAAAAAAAL2hkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAABQaWN0dXJlSGFuZGxlcgAAAAFvbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABL3N0YmwAAACcc3RzZAAAAAAAAAABAAAAjGF2MDEAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAQABAAEgAAABIAAAAAAAAAAEXTGF2YzYzLjI0LjEwMCBsaWJzdnRhdjEAAAAAAAAAAAAY//8AAAAMYXYxQ4EADAAAAAAKZmllbAEAAAAAEHBhc3AAAAABAAAAAQAAABBjY3N0AAAAAHwAAAAAAAAYc3R0cwAAAAAAAAABAAAAAwAACAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAAA9zZHRwAAAAACAYEAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAwAAAAEAAAAgc3RzegAAAAAAAAAAAAAAAwAAAWMAAAA1AAAAAwAAABRzdGNvAAAAAAAAAAEAAAP7AAABo21kYXQKCwIAAAVVf/xq+YBAMtMCFAC14JDdL+vHFyn5cfBFdwDs8G2XVPkikwnGbm0eRD3dwoj2XcFz3i8T7WDaNxiNwTRKOlCpXWNU+DL3q8dnIYVf2Yh9DfsAtQSPcvwbpW/hW832wtJi2W/spvqtAjfBBpbDsCYkuCa1RImBt3lYrApqIx96uRF7vNjZBX0OBflGzU98SjDAiWNyqQkO1EOmA0lle6oT0KpaoJxllaqrZkqtqW6aGDePXOfpjZtL3Dkj1otVlviheVEUs0iH1yDonA9SsvIVs5Npw2WJjIzq3Red/Sziwc8jbmRYHPCkUIBh3Zm46ciMgT1Nck+ZVUREYghiWJHN7fezUSaBv13ITgl2fMsCctxOn6fDUPGELjGw52xQPLTqqFZmzpKk6O9Qmz34HCDnBI3uozDrgBU/fHl8udvb748NW6QfTqtpNLHSRA9f/R1fe189xQp+6it1p9/QMiAoAgBAAAAd7QIIEEAz7wDAAMpXPYZZM9Qv8v4qQT9xgDIRMAIAAABJO+AAAAY+IAwAl8AaAZg=";

const STILL_AVIF =
	"AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAACRAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAABAAAAAQAAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAACZbWRhdAoLAgAABVV//Gr5gEAygQEQAM2CEUSCAj4ACNgBWdwDrNT7Al8ttG2XrnJgE4+HHthTF1V11Udn1E8Y/BesErcpeNw/0B2YEvbHho5Yr+bQMnMgQdPmufzH6OWXgaKsEu8yjmwsUnXhEgSYGNOB4MkvF6YhWCZ9rPQ/ZQy5WG9600EbQ2aBsIBrNxZD+EMqMUw=";

const noisyCanvas = (width: number, height: number) => {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext("2d");

	if (!context) throw new Error("no canvas");

	for (let step = 0; step < 400; step++) {
		context.fillStyle = `hsl(${(step * 37) % 360} 70% 50%)`;

		context.fillRect(
			(step * 97) % width,
			(step * 61) % height,
			width / 10,
			height / 10,
		);
	}

	return { canvas, context };
};

const pngFile = async (width: number, height: number) => {
	const { canvas } = noisyCanvas(width, height);
	const blob = await canvas.convertToBlob({ type: "image/png" });

	return new File([blob], "photo.png", { type: "image/png" });
};

const sizeOf = async (file: File) => {
	const bitmap = await createImageBitmap(file);
	const size = { width: bitmap.width, height: bitmap.height };

	bitmap.close();

	return size;
};

const pixelArtFile = async () => {
	const canvas = new OffscreenCanvas(64, 64);
	const context = canvas.getContext("2d");

	if (!context) throw new Error("no canvas");

	for (let index = 0; index < 64 * 64; index++) {
		context.fillStyle = `hsl(${((index * 7919) % 16) * 22} 90% 50%)`;
		context.fillRect(index % 64, Math.floor(index / 64), 1, 1);
	}

	const blob = await canvas.convertToBlob({ type: "image/png" });

	return new File([blob], "sprite.png", { type: "image/png" });
};

const pixelsOf = async (file: File) => {
	const bitmap = await createImageBitmap(file);
	const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
	const context = canvas.getContext("2d");

	if (!context) throw new Error("no canvas");

	context.drawImage(bitmap, 0, 0);
	bitmap.close();

	return context.getImageData(0, 0, canvas.width, canvas.height).data;
};

const videoFile = async (
	codec: VideoCodec,
	width: number,
	height: number,
	quality: Quality,
) => {
	const { canvas, context } = noisyCanvas(width, height);

	const output = new Output({
		format: new WebMOutputFormat(),
		target: new BufferTarget(),
	});

	const source = new CanvasSource(canvas, { codec, quality });

	output.addVideoTrack(source, { frameRate: 30 });
	output.setMetadataTags({ title: "Holiday at home", comment: "52.5,13.4" });
	await output.start();

	for (let frame = 0; frame < 15; frame++) {
		context.fillStyle = `hsl(${frame * 24} 80% 50%)`;
		context.fillRect(frame * 10, frame * 10, width / 4, height / 4);
		await source.add(frame / 30, 1 / 30);
	}

	await output.finalize();

	const buffer = output.target.buffer;

	if (!buffer) throw new Error("no video");

	return new File([buffer], "clip.webm", { type: "video/webm" });
};

const describeVideo = async (file: File) => {
	const input = new Input({
		source: new BlobSource(file),
		formats: ALL_FORMATS,
	});

	try {
		const track = await input.getPrimaryVideoTrack();

		return {
			codec: await track?.getCodec(),
			width: (await track?.getDisplayWidth()) ?? 0,
			height: (await track?.getDisplayHeight()) ?? 0,
			tags: await input.getMetadataTags(),
		};
	} finally {
		input.dispose();
	}
};

describe("image optimization", () => {
	it("re-encodes a large PNG as WebP within the edge bound", async () => {
		const original = await pngFile(5000, 3750);
		const optimized = await optimizeImage(original);

		expect(optimized.type).toBe("image/webp");
		expect(optimized.name).toBe("photo.webp");
		expect(optimized.size).toBeLessThan(original.size);

		expect(await sizeOf(optimized)).toEqual({
			width: MAX_IMAGE_EDGE,
			height: 3072,
		});
	});

	it("keeps the resolution of a 4K screenshot", async () => {
		const optimized = await optimizeImage(await pngFile(3840, 2160));

		expect(optimized.type).toBe("image/webp");
		expect(await sizeOf(optimized)).toEqual({ width: 3840, height: 2160 });
	});

	it("keeps every pixel of a small image", async () => {
		const original = await pixelArtFile();
		const optimized = await optimizeImage(original);

		expect(optimized.size).toBeLessThanOrEqual(original.size);
		expect(await pixelsOf(optimized)).toEqual(await pixelsOf(original));
	});

	it("keeps an animated AVIF animated", async () => {
		const optimized = await optimizeMedia(avifFile(ANIMATED_AVIF));

		const decoder = new ImageDecoder({
			data: await optimized.arrayBuffer(),
			type: optimized.type,
		});

		await decoder.tracks.ready;
		await decoder.completed;

		expect(optimized.type).toBe("image/avif");
		expect(optimized.name).toBe("clip.avif");
		expect(decoder.tracks.selectedTrack?.frameCount).toBe(3);

		decoder.close();
	});

	it("re-encodes a still AVIF as WebP", async () => {
		const optimized = await optimizeImage(avifFile(STILL_AVIF));

		expect(optimized.type).toBe("image/webp");
		expect(await sizeOf(optimized)).toEqual({ width: 64, height: 64 });
	});

	it("runs in the worker through optimizeMedia", async () => {
		const optimized = await optimizeMedia(await pngFile(1200, 900));

		expect(optimized.type).toBe("image/webp");
		expect(await sizeOf(optimized)).toEqual({ width: 1200, height: 900 });
	});
});

describe("video optimization", () => {
	it("transcodes a large VP8 video to VP9 without its tags", async () => {
		const original = await videoFile(
			"vp8",
			2560,
			1440,
			new Quality("very-high"),
		);

		const progress: number[] = [];

		const optimized = await optimizeVideo(
			original,
			new AbortController().signal,
			(fraction) => progress.push(fraction),
		);

		const result = await describeVideo(optimized);

		expect(optimized.type).toBe("video/webm");
		expect(result.codec).toBe("vp9");
		expect(Math.max(result.width, result.height)).toBe(MAX_VIDEO_EDGE);
		expect(result.tags.title).toBeUndefined();
		expect(result.tags.comment).toBeUndefined();
		expect(progress.length).toBeGreaterThan(0);
	});

	it("waits between frames while the app reports interaction", async () => {
		const original = await videoFile(
			"vp8",
			1280,
			720,
			new Quality("very-high"),
		);

		let held = true;
		let waits = 0;
		let finished = false;

		const pace = async () => {
			while (held) {
				waits += 1;
				await new Promise((resolve) => setTimeout(resolve, 20));
			}
		};

		const run = optimizeVideo(
			original,
			new AbortController().signal,
			() => undefined,
			pace,
		).then((optimized) => {
			finished = true;

			return optimized;
		});

		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(finished).toBe(false);
		expect(waits).toBeGreaterThan(5);

		held = false;

		expect((await describeVideo(await run)).codec).toBe("vp9");
	});

	it("keeps a small VP9 video's stream and drops its tags", async () => {
		const original = await videoFile(
			"vp9",
			640,
			360,
			new Quality({ bitrate: 500_000 }),
		);

		const before = await describeVideo(original);

		const optimized = await optimizeVideo(
			original,
			new AbortController().signal,
			() => undefined,
		);

		const result = await describeVideo(optimized);

		expect(before.tags.title).toBe("Holiday at home");
		expect(result.codec).toBe("vp9");

		expect({ width: result.width, height: result.height }).toEqual({
			width: 640,
			height: 360,
		});

		expect(result.tags.title).toBeUndefined();
	});
});
