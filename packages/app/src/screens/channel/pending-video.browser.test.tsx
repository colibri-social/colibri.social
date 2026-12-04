import { afterEach, expect, it } from "vitest";
import { setLatency } from "../../data/mock/source";
import {
	articleWithText,
	cleanupMounted,
	main,
	mount,
	until,
	wait,
} from "./desktop-test-kit";
import { devFeed, paintedCanvas, videoFile } from "./video-test-kit";

afterEach(() => {
	cleanupMounted();
	setLatency(0);
});

const thumbnail = async () => {
	const { canvas } = paintedCanvas();

	const blob = await new Promise<Blob>((resolve, reject) =>
		canvas.toBlob(
			(value) => (value ? resolve(value) : reject(new Error("no blob"))),
			"image/png",
		),
	);

	return URL.createObjectURL(blob);
};

const watchForErrors = (row: () => HTMLElement | undefined) => {
	let seen = false;

	const observer = new MutationObserver(() => {
		if (row()?.querySelector("[data-media-error]")) seen = true;
	});

	observer.observe(main(), { childList: true, subtree: true });

	return {
		seen: () => seen || !!row()?.querySelector("[data-media-error]"),
		stop: () => observer.disconnect(),
	};
};

it("never shows a load error on a video that is still sending", async () => {
	const { store } = await mount();
	const feed = devFeed(store);
	const file = await videoFile();

	setLatency(900);

	const row = () => {
		const root = main();

		return root ? articleWithText(root, "Pending clip") : undefined;
	};

	const errors = watchForErrors(row);

	const sent = feed.send({
		text: "Pending clip",
		files: [{ file, previewSrc: await thumbnail() }],
	});

	await until(() => !!row()?.querySelector("[data-media-tile]"));
	expect(row()?.dataset.state).toBe("pending");
	await wait(700);
	expect(errors.seen()).toBe(false);
	errors.stop();
	await sent;
});

it("never shows a load error on a video sent before its thumbnail is ready", async () => {
	const { store } = await mount();
	const feed = devFeed(store);
	const file = await videoFile();

	setLatency(900);

	const row = () => {
		const root = main();

		return root ? articleWithText(root, "Clip without a thumbnail") : undefined;
	};

	const errors = watchForErrors(row);

	const sent = feed.send({
		text: "Clip without a thumbnail",
		files: [{ file }],
	});

	await until(() => !!row()?.querySelector("[data-media-tile]"));
	await wait(700);
	expect(errors.seen()).toBe(false);
	errors.stop();
	await sent;
});
