import { classifyThrown, createLogger } from "@colibri-social/lib";
import { isOptimizable, isStrippableImage } from "./rules";
import { parseImage } from "./strip";
import type { OptimizeReply, OptimizeRequest } from "./worker";

export type OptimizeOptions = {
	signal?: AbortSignal;
	onProgress?: (fraction: number) => void;
};

const BUSY_NOTICE_MS = 100;

const INTERACTION_EVENTS = ["scroll", "wheel", "touchmove"] as const;

const log = createLogger("optimize");
const active = new Set<Worker>();

let lastBusyAt = 0;
let listening = false;

const noticeBusy = () => {
	const now = performance.now();

	if (now - lastBusyAt < BUSY_NOTICE_MS) return;

	lastBusyAt = now;

	for (const worker of active) {
		worker.postMessage({ t: "busy" } satisfies OptimizeRequest);
	}
};

const listenForInteraction = () => {
	if (listening || typeof window === "undefined") return;

	listening = true;

	for (const type of INTERACTION_EVENTS) {
		window.addEventListener(type, noticeBusy, { capture: true, passive: true });
	}
};

const aborted = () => {
	return new DOMException("Optimization cancelled", "AbortError");
};

const inWorker = (file: File, options: OptimizeOptions) => {
	return new Promise<File>((resolve, reject) => {
		const worker = new Worker(new URL("./worker.ts", import.meta.url), {
			type: "module",
		});

		const finish = () => {
			active.delete(worker);
			worker.terminate();
			options.signal?.removeEventListener("abort", cancel);
		};

		const cancel = () => {
			finish();
			reject(aborted());
		};

		if (options.signal?.aborted) {
			cancel();

			return;
		}

		options.signal?.addEventListener("abort", cancel, { once: true });

		worker.addEventListener("message", (event: MessageEvent<OptimizeReply>) => {
			const reply = event.data;

			if (reply.t === "progress") {
				options.onProgress?.(reply.fraction);

				return;
			}

			finish();

			if (reply.t === "done") resolve(reply.file);
			else reject(new Error(reply.message));
		});

		worker.addEventListener("error", (event) => {
			finish();
			reject(new Error(event.message || "optimizer worker failed"));
		});

		listenForInteraction();
		active.add(worker);
		worker.postMessage({ t: "start", file } satisfies OptimizeRequest);
	});
};

const strippedOnly = async (file: File) => {
	if (!isStrippableImage(file.type)) return file;

	const parsed = parseImage(
		new Uint8Array(await file.arrayBuffer()),
		file.type,
	);

	return parsed
		? new File([parsed.stripped as BlobPart], file.name, {
				type: file.type,
				lastModified: file.lastModified,
			})
		: file;
};

export const optimizeMedia = async (
	file: File,
	options: OptimizeOptions = {},
): Promise<File> => {
	if (!isOptimizable(file.type)) return file;

	try {
		const startedAt = performance.now();
		const optimized = await inWorker(file, options);

		log.info("media optimized", {
			from: file.type,
			to: optimized.type,
			bytesBefore: file.size,
			bytesAfter: optimized.size,
			ms: Math.round(performance.now() - startedAt),
		});

		options.onProgress?.(1);

		return optimized;
	} catch (error) {
		options.signal?.throwIfAborted();

		log.warn("media optimization failed, uploading the original", {
			code: classifyThrown(error).code,
			type: file.type,
		});

		return strippedOnly(file);
	}
};
