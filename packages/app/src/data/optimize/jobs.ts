import { type OptimizeOptions, optimizeMedia } from "./index";
import { isOptimizable, isOptimizableVideo } from "./rules";

export type OptimizeJob = {
	result: Promise<File>;
	progress: () => number;
	listen: (listener: (fraction: number) => void) => () => void;
	cancel: () => void;
};

type Optimize = (file: File, options: OptimizeOptions) => Promise<File>;

type Lane = { limit: number; running: number; waiting: (() => void)[] };

const lane = (limit: number): Lane => {
	return { limit, running: 0, waiting: [] };
};

const cores =
	(typeof navigator === "undefined" ? 0 : navigator.hardwareConcurrency) || 4;

export const VIDEO_PARALLELISM = Math.max(
	1,
	Math.min(3, Math.floor(cores / 3)),
);

const IMAGE_PARALLELISM = Math.max(2, Math.min(6, Math.floor(cores / 2)));

const lanes = {
	video: lane(VIDEO_PARALLELISM),
	image: lane(IMAGE_PARALLELISM),
};

const jobs = new WeakMap<File, OptimizeJob>();

let optimize: Optimize = optimizeMedia;

const enter = (target: Lane, signal: AbortSignal) => {
	return new Promise<void>((resolve, reject) => {
		signal.throwIfAborted();

		if (target.running < target.limit) {
			target.running += 1;
			resolve();

			return;
		}

		const start = () => {
			signal.removeEventListener("abort", leaveQueue);
			target.running += 1;
			resolve();
		};

		const leaveQueue = () => {
			target.waiting = target.waiting.filter((entry) => entry !== start);
			reject(signal.reason);
		};

		target.waiting.push(start);
		signal.addEventListener("abort", leaveQueue, { once: true });
	});
};

const leave = (target: Lane) => {
	target.running -= 1;
	target.waiting.shift()?.();
};

const settled = (file: File): OptimizeJob => {
	return {
		result: Promise.resolve(file),
		progress: () => 1,
		listen: () => () => undefined,
		cancel: () => undefined,
	};
};

export const setOptimizer = (next: Optimize) => {
	optimize = next;
};

export const startOptimizing = (file: File): OptimizeJob => {
	const known = jobs.get(file);

	if (known) return known;

	const controller = new AbortController();
	const listeners = new Set<(fraction: number) => void>();
	const target = isOptimizableVideo(file.type) ? lanes.video : lanes.image;

	let progress = 0;

	const report = (fraction: number) => {
		progress = fraction;

		for (const listener of listeners) listener(fraction);
	};

	const run = async () => {
		if (!isOptimizable(file.type)) return file;

		await enter(target, controller.signal);

		try {
			controller.signal.throwIfAborted();

			return await optimize(file, {
				signal: controller.signal,
				onProgress: report,
			});
		} finally {
			leave(target);
		}
	};

	const result = run().then((optimized) => {
		report(1);

		if (optimized !== file) jobs.set(optimized, settled(optimized));

		return optimized;
	});

	const job: OptimizeJob = {
		result,
		progress: () => progress,
		listen: (listener) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
		cancel: () => {
			jobs.delete(file);

			controller.abort(
				new DOMException("Optimization cancelled", "AbortError"),
			);
		},
	};

	result.catch(() => {
		if (jobs.get(file) === job) jobs.delete(file);
	});

	jobs.set(file, job);

	return job;
};

export const cancelOptimizing = (file: File) => {
	jobs.get(file)?.cancel();
};

export const optimized = async (
	file: File,
	onProgress?: (fraction: number) => void,
) => {
	const job = startOptimizing(file);

	if (!onProgress) return job.result;

	const stop = job.listen(onProgress);

	onProgress(job.progress());

	try {
		return await job.result;
	} finally {
		stop();
	}
};
