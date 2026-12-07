export type PlayoutSync = {
	samples: readonly number[];
	audioDelayMs: number;
	videoDelayMs: number;
};

type DelayedReceiver = {
	jitterBufferTarget?: number | null;
};

const SAMPLES_PER_STEP = 3;

const DEAD_BAND_MS = 40;

const CORRECTION_SHARE = 0.8;

export const MAX_PLAYOUT_DELAY_MS = 600;

const AUDIBLE_LEVEL = 0.002;

export const isAudible = (level: number | undefined): boolean => {
	return (level ?? 0) >= AUDIBLE_LEVEL;
};

export const INITIAL_PLAYOUT_SYNC: PlayoutSync = {
	samples: [],
	audioDelayMs: 0,
	videoDelayMs: 0,
};

const median = (values: readonly number[]): number => {
	const sorted = [...values].sort((a, b) => a - b);

	return sorted[Math.floor(sorted.length / 2)] as number;
};

const clamp = (value: number): number => {
	return Math.max(-MAX_PLAYOUT_DELAY_MS, Math.min(MAX_PLAYOUT_DELAY_MS, value));
};

export const stepPlayoutSync = (
	sync: PlayoutSync,
	audioAheadMs: number | undefined,
): PlayoutSync => {
	if (audioAheadMs === undefined) return sync;

	const samples = [...sync.samples, audioAheadMs];

	if (samples.length < SAMPLES_PER_STEP) return { ...sync, samples };

	const offset = median(samples);

	if (Math.abs(offset) < DEAD_BAND_MS) return { ...sync, samples: [] };

	const held = sync.audioDelayMs - sync.videoDelayMs;
	const next = Math.round(clamp(held + offset * CORRECTION_SHARE));

	return {
		samples: [],
		audioDelayMs: Math.max(0, next),
		videoDelayMs: Math.max(0, -next),
	};
};

export const applyPlayoutDelay = (
	receiver: DelayedReceiver | undefined,
	delayMs: number,
): boolean => {
	if (!receiver || !("jitterBufferTarget" in receiver)) return false;

	const target = delayMs > 0 ? delayMs : null;

	if (receiver.jitterBufferTarget === target) return true;

	try {
		receiver.jitterBufferTarget = target;
	} catch {
		return false;
	}

	return true;
};
