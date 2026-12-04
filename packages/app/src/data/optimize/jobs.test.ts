import { afterEach, describe, expect, it } from "vitest";
import { optimizeMedia } from "./index";
import {
	cancelOptimizing,
	optimized,
	setOptimizer,
	startOptimizing,
	VIDEO_PARALLELISM,
} from "./jobs";

const image = (name = "photo.png") => {
	return new File([new Uint8Array(4)], name, { type: "image/png" });
};

const video = (name = "clip.mov") => {
	return new File([new Uint8Array(4)], name, { type: "video/quicktime" });
};

afterEach(() => setOptimizer(optimizeMedia));

describe("optimization jobs", () => {
	it("reuses the running job for the same file", async () => {
		let calls = 0;

		setOptimizer(async (file) => {
			calls += 1;

			return file;
		});

		const file = image();

		expect(startOptimizing(file)).toBe(startOptimizing(file));
		await startOptimizing(file).result;
		expect(calls).toBe(1);
	});

	it("rejects with an abort when cancelled", async () => {
		setOptimizer(
			(_file, options) =>
				new Promise((_resolve, reject) =>
					options.signal?.addEventListener("abort", () =>
						reject(options.signal?.reason),
					),
				),
		);

		const file = image();
		const job = startOptimizing(file);

		cancelOptimizing(file);

		await expect(job.result).rejects.toMatchObject({ name: "AbortError" });
		expect(startOptimizing(file)).not.toBe(job);
	});

	it("starts a job for a file it hasn't seen and reports progress", async () => {
		const output = image("photo.webp");

		setOptimizer(async (_file, options) => {
			options.onProgress?.(0.5);

			return output;
		});

		const seen: number[] = [];

		expect(await optimized(image(), (fraction) => seen.push(fraction))).toBe(
			output,
		);

		expect(seen).toContain(0.5);
		expect(seen.at(-1)).toBe(1);
	});

	it("doesn't optimize its own output again", async () => {
		let calls = 0;
		const output = image("photo.webp");

		setOptimizer(async () => {
			calls += 1;

			return output;
		});

		await optimized(image());
		expect(await optimized(output)).toBe(output);
		expect(calls).toBe(1);
	});

	it("caps how many videos run at once", async () => {
		let running = 0;
		let peak = 0;

		setOptimizer(async (file) => {
			running += 1;
			peak = Math.max(peak, running);
			await new Promise((resolve) => setTimeout(resolve, 5));
			running -= 1;

			return file;
		});

		const clips = Array.from({ length: VIDEO_PARALLELISM + 2 }, (_, index) =>
			optimized(video(`${index}.mov`)),
		);

		await Promise.all(clips);
		expect(peak).toBe(VIDEO_PARALLELISM);
	});

	it("passes files it can't optimize through", async () => {
		let calls = 0;

		setOptimizer(async (file) => {
			calls += 1;

			return file;
		});

		const pdf = new File(["%PDF"], "doc.pdf", { type: "application/pdf" });

		expect(await optimized(pdf)).toBe(pdf);
		expect(calls).toBe(0);
	});
});
