import { optimizeImage } from "./image";
import { isOptimizableVideo } from "./rules";
import { optimizeVideo } from "./video";

export type OptimizeRequest = { t: "start"; file: File } | { t: "busy" };

export type OptimizeReply =
	| { t: "progress"; fraction: number }
	| { t: "done"; file: File }
	| { t: "error"; message: string };

const QUIET_AFTER_BUSY_MS = 300;
const BUSY_POLL_MS = 50;
const PROGRESS_INTERVAL_MS = 100;

const controller = new AbortController();

let quietAt = 0;
let lastProgressAt = 0;

const reply = (message: OptimizeReply) => {
	self.postMessage(message);
};

const sleep = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

const pace = async () => {
	while (performance.now() < quietAt) await sleep(BUSY_POLL_MS);
};

const progress = (fraction: number) => {
	const now = performance.now();

	if (now - lastProgressAt < PROGRESS_INTERVAL_MS) return;

	lastProgressAt = now;
	reply({ t: "progress", fraction });
};

const start = (file: File) => {
	const work = isOptimizableVideo(file.type)
		? optimizeVideo(file, controller.signal, progress, pace)
		: optimizeImage(file);

	work.then(
		(optimized) => reply({ t: "done", file: optimized }),
		(error: unknown) =>
			reply({
				t: "error",
				message: error instanceof Error ? error.message : String(error),
			}),
	);
};

self.addEventListener("message", (event: MessageEvent<OptimizeRequest>) => {
	const request = event.data;

	if (request.t === "busy") {
		quietAt = performance.now() + QUIET_AFTER_BUSY_MS;

		return;
	}

	start(request.file);
});
