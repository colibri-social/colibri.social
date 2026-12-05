import { createLogger } from "@colibri-social/lib";

export type AvSyncReading = {
	videoLagMs: number | null;
	audioLagMs: number | null;
	holdMs: number;
};

export type AvSync = {
	video: (lagMs: number) => void;
	audio: (lagMs: number) => void;
	reading: () => AvSyncReading;
};

type Sample = { at: number; lag: number };

export const AV_SYNC_WINDOW_MS = 2_000;
export const AV_SYNC_MIN_SAMPLES = 10;
export const AV_SYNC_MAX_HOLD_MS = 300;
const AV_SYNC_HYSTERESIS_MS = 15;

export const NO_SYNC: AvSyncReading = {
	videoLagMs: null,
	audioLagMs: null,
	holdMs: 0,
};

const log = createLogger("screen-capture");

export const sharedNow = (): number => {
	return performance.timeOrigin + performance.now();
};

const median = (samples: Sample[]): number | null => {
	if (samples.length < AV_SYNC_MIN_SAMPLES) return null;

	const sorted = samples.map((sample) => sample.lag).sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);

	return sorted.length % 2 === 1
		? (sorted[middle] as number)
		: ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
};

const holdFor = (videoLag: number, audioLag: number): number => {
	return Math.round(
		Math.min(AV_SYNC_MAX_HOLD_MS, Math.max(0, videoLag - audioLag)),
	);
};

export const createAvSync = (options: {
	onHold: (holdMs: number) => void;
	fixedVideoLagMs?: number;
	now?: () => number;
}): AvSync => {
	const now = options.now ?? (() => performance.now());
	const videoSamples: Sample[] = [];
	const audioSamples: Sample[] = [];
	let holdMs = 0;

	const record = (samples: Sample[], lag: number) => {
		const at = now();

		samples.push({ at, lag });

		while (
			samples.length > 0 &&
			at - (samples[0] as Sample).at > AV_SYNC_WINDOW_MS
		) {
			samples.shift();
		}
	};

	const videoLag = (): number | null => {
		return options.fixedVideoLagMs ?? median(videoSamples);
	};

	const settle = () => {
		const video = videoLag();
		const audio = median(audioSamples);

		if (video === null || audio === null) return;

		const target = holdFor(video, audio);

		if (Math.abs(target - holdMs) < AV_SYNC_HYSTERESIS_MS) return;

		holdMs = target;
		options.onHold(holdMs);
	};

	return {
		video: (lagMs) => {
			record(videoSamples, lagMs);
		},
		audio: (lagMs) => {
			record(audioSamples, lagMs);
			settle();
		},
		reading: () => {
			return {
				videoLagMs: videoLag(),
				audioLagMs: median(audioSamples),
				holdMs,
			};
		},
	};
};

export const createBridgeSync = (
	audio: { hold: (holdMs: number) => void },
	fixedVideoLagMs?: number,
): AvSync => {
	let reported = false;

	const sync = createAvSync({
		fixedVideoLagMs,
		onHold: (holdMs) => {
			audio.hold(holdMs);

			if (reported) return;

			reported = true;

			log.info("holding the screen sound to match the picture", {
				...sync.reading(),
			});
		},
	});

	return sync;
};
