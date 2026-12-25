import { createRoot } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it } from "vitest";
import { optimizeMedia } from "../../../../data/optimize";
import type { OptimizeOptions } from "../../../../data/optimize/index";
import { setOptimizer } from "../../../../data/optimize/jobs";
import {
	type AttachmentDraft,
	createAttachmentDraft,
	tooLargeMessage,
} from "./attachment-draft";

type Pending = {
	file: File;
	options: OptimizeOptions;
	resolve: (file: File) => void;
};

const MEGABYTE = 1024 * 1024;

let dispose: (() => void) | undefined;
let finishJobs: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	finishJobs?.();
	finishJobs = undefined;
	setOptimizer(optimizeMedia);
});

const controlledOptimizer = () => {
	const pending: Pending[] = [];

	finishJobs = () => {
		for (const { file, resolve } of pending) resolve(file);
	};

	setOptimizer(
		(file, options) =>
			new Promise<File>((resolve, reject) => {
				options.signal?.addEventListener("abort", () =>
					reject(options.signal?.reason),
				);

				pending.push({ file, options, resolve });
			}),
	);

	return pending;
};

const setup = (
	maxBytes = 50 * MEGABYTE,
	thumbnail: (file: File) => Promise<string | undefined> = async () =>
		undefined,
) => {
	const notices: string[] = [];
	let draft: AttachmentDraft | undefined;

	createRoot((done) => {
		dispose = done;

		draft = createAttachmentDraft({
			maxBytes: () => maxBytes,
			notify: (message) => notices.push(message),
			thumbnail,
		});
	});

	return { draft: draft as AttachmentDraft, notices };
};

const video = (name: string, size: number) => {
	const file = new File([new Uint8Array(4)], name, { type: "video/mp4" });

	Object.defineProperty(file, "size", { value: size });

	return file;
};

const until = async (check: () => boolean) => {
	for (let round = 0; round < 100 && !check(); round++) {
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
};

describe("attachment optimization", () => {
	it("accepts a video over the limit and optimizes it on attach", async () => {
		const pending = controlledOptimizer();
		const { draft, notices } = setup();
		const original = video("clip.mov", 120 * MEGABYTE);

		draft.addFiles([original]);
		await until(() => pending.length === 1);

		expect(draft.items()).toHaveLength(1);
		expect(draft.items()[0]?.progress).toBe(0);
		expect(notices).toEqual([]);

		const smaller = video("clip.webm", 8 * MEGABYTE);

		pending[0]?.resolve(smaller);
		await until(() => draft.items()[0]?.ready !== undefined);

		expect(draft.items()[0]?.progress).toBeUndefined();
		expect(draft.take().map((taken) => taken.file)).toEqual([smaller]);
	});

	it("shows optimization progress in the tray", async () => {
		const pending = controlledOptimizer();
		const { draft } = setup();
		const host = document.createElement("div");

		document.body.append(host);

		const stop = render(() => <draft.Tray />, host);

		draft.addFiles([video("clip.mov", 10 * MEGABYTE)]);
		await until(() => pending.length === 1);
		pending[0]?.options.onProgress?.(0.4);
		await until(() => draft.items()[0]?.progress === 0.4);

		expect(host.querySelector('[role="progressbar"]')).not.toBeNull();

		stop();
		host.remove();
	});

	it("cancels the optimization when the file is removed", async () => {
		const pending = controlledOptimizer();
		const { draft } = setup();

		draft.addFiles([video("clip.mov", 10 * MEGABYTE)]);
		await until(() => pending.length === 1);
		draft.remove(draft.items()[0]?.id ?? "");

		expect(pending[0]?.options.signal?.aborted).toBe(true);
	});

	it("marks the file failed when the optimized file is still too large", async () => {
		const pending = controlledOptimizer();
		const { draft, notices } = setup();

		draft.addFiles([video("clip.mov", 200 * MEGABYTE)]);
		await until(() => pending.length === 1);
		pending[0]?.resolve(video("clip.webm", 60 * MEGABYTE));
		await until(() => draft.items()[0]?.failed === true);

		expect(notices).toEqual([tooLargeMessage("clip.mov", 50 * MEGABYTE)]);
	});

	it("hands the original over when it is sent before optimization ends", async () => {
		const pending = controlledOptimizer();
		const { draft } = setup();
		const original = video("clip.mov", 10 * MEGABYTE);

		draft.addFiles([original]);
		await until(() => pending.length === 1);

		expect(draft.take().map((taken) => taken.file)).toEqual([original]);
		expect(pending[0]?.options.signal?.aborted).toBe(false);
	});

	it("takes the thumbnail from the optimized video when the original has none", async () => {
		const pending = controlledOptimizer();
		const smaller = video("clip.webm", 8 * MEGABYTE);

		const { draft } = setup(undefined, async (file) =>
			file === smaller ? "blob:frame" : undefined,
		);

		draft.addFiles([video("clip.mov", 10 * MEGABYTE)]);
		await until(() => pending.length === 1);
		expect(draft.items()[0]?.previewSrc).toBeUndefined();

		pending[0]?.resolve(smaller);
		await until(() => draft.items()[0]?.previewSrc !== undefined);

		expect(draft.items()[0]?.previewSrc).toBe("blob:frame");
	});

	it("stops looking for a thumbnail when the video is removed", async () => {
		const pending = controlledOptimizer();
		const tried: string[] = [];

		const { draft } = setup(undefined, async (file) => {
			tried.push(file.name);

			return undefined;
		});

		draft.addFiles([video("clip.mov", 10 * MEGABYTE)]);
		await until(() => pending.length === 1);
		draft.remove(draft.items()[0]?.id ?? "");
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(tried).toEqual(["clip.mov"]);
		expect(pending).toHaveLength(1);
		expect(draft.items()).toHaveLength(0);
	});
});
