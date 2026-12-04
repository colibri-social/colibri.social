import { type mount, wait } from "./desktop-test-kit";

export const devFeed = (store: Awaited<ReturnType<typeof mount>>["store"]) => {
	const hq = store.communities
		.value()
		?.find((entry) => entry.did === "did:plc:colibrihqspace2a4b6c8d");

	if (!hq) throw new Error("hq missing");

	const dev = store.space(hq).channelBySlug("dev");

	if (!dev) throw new Error("dev missing");

	return store.channel(dev.space);
};

export const paintedCanvas = () => {
	const canvas = document.createElement("canvas");

	canvas.width = 64;
	canvas.height = 48;

	const context = canvas.getContext("2d");

	if (context) {
		context.fillStyle = "#3a7";
		context.fillRect(0, 0, 64, 48);
	}

	return { canvas, context };
};

export const videoFile = async () => {
	const { canvas, context } = paintedCanvas();
	const stream = canvas.captureStream(30);
	const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
	const chunks: Blob[] = [];

	recorder.ondataavailable = (event) => chunks.push(event.data);

	const stopped = new Promise((resolve) => {
		recorder.onstop = resolve;
	});

	recorder.start();

	for (let frame = 0; frame < 12; frame++) {
		if (context) {
			context.fillStyle = frame % 2 ? "#a37" : "#3a7";
			context.fillRect(0, 0, 64, 48);
		}

		await wait(30);
	}

	recorder.stop();
	await stopped;

	return new File(chunks, "clip.webm", { type: "video/webm" });
};
