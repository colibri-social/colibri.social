import type { VideoStatsSample } from "./video-stats";

export type MotionMode = {
	level: number;
	hotStreak: number;
	coolStreak: number;
	stallStreak: number;
	recoveryPolls: number;
	lastMove: "down" | "up" | null;
	disabled: boolean;
};

type QpRange = {
	high: number;
	settled: number;
};

type MotionSample = Pick<
	VideoStatsSample,
	"qp" | "codec" | "fps" | "captureFps" | "limitation"
>;

const HOT_POLLS_TO_STEP_DOWN = 3;

const STALL_POLLS_TO_DISABLE = 2;

const MIN_STALL_CAPTURE_FPS = 5;

export const MOTION_RECOVERY_POLLS = 15;

export const MAX_MOTION_RECOVERY_POLLS = 120;

const RESOLUTION_DIVISORS: readonly number[] = [1, 4 / 3, 2];

const QP_RANGES: Record<string, QpRange> = {
	h264: { high: 37, settled: 31 },
	vp8: { high: 95, settled: 62 },
	vp9: { high: 185, settled: 140 },
	av1: { high: 205, settled: 175 },
};

export const INITIAL_MOTION_MODE: MotionMode = {
	level: 0,
	hotStreak: 0,
	coolStreak: 0,
	stallStreak: 0,
	recoveryPolls: MOTION_RECOVERY_POLLS,
	lastMove: null,
	disabled: false,
};

const MAX_MOTION_LEVEL = RESOLUTION_DIVISORS.length - 1;

const HIGH_FRAMERATE = 60;

const HIGH_FRAMERATE_MOTION_LEVEL = 1;

export const motionMaxLevelFor = (framerate: number): number => {
	return framerate >= HIGH_FRAMERATE
		? HIGH_FRAMERATE_MOTION_LEVEL
		: MAX_MOTION_LEVEL;
};

export const motionScaleFor = (mode: MotionMode | undefined): number => {
	return RESOLUTION_DIVISORS[mode?.level ?? 0] ?? 1;
};

const stalledAt = (mode: MotionMode, sample: MotionSample): boolean => {
	return (
		mode.level > 0 &&
		(sample.captureFps ?? 0) >= MIN_STALL_CAPTURE_FPS &&
		(sample.fps ?? 0) === 0
	);
};

export const stepMotionMode = (
	mode: MotionMode,
	sample: MotionSample | undefined,
	maxLevel = MAX_MOTION_LEVEL,
): MotionMode => {
	if (mode.disabled || !sample) return mode;

	if (stalledAt(mode, sample)) {
		const stallStreak = mode.stallStreak + 1;

		return stallStreak < STALL_POLLS_TO_DISABLE
			? { ...mode, stallStreak }
			: { ...INITIAL_MOTION_MODE, disabled: true };
	}

	const range = QP_RANGES[sample.codec?.toLowerCase() ?? ""];
	const qp = sample.qp;

	if (!range || qp === undefined || sample.limitation === "bandwidth") {
		return mode.stallStreak === 0 ? mode : { ...mode, stallStreak: 0 };
	}

	if (qp >= range.high) {
		const hotStreak = mode.hotStreak + 1;

		if (hotStreak < HOT_POLLS_TO_STEP_DOWN || mode.level >= maxLevel) {
			return { ...mode, hotStreak, coolStreak: 0, stallStreak: 0 };
		}

		return {
			...mode,
			level: mode.level + 1,
			hotStreak: 0,
			coolStreak: 0,
			stallStreak: 0,
			recoveryPolls:
				mode.lastMove === "up"
					? Math.min(mode.recoveryPolls * 2, MAX_MOTION_RECOVERY_POLLS)
					: mode.recoveryPolls,
			lastMove: "down",
		};
	}

	if (mode.level === 0 || qp > range.settled) {
		return { ...mode, hotStreak: 0, coolStreak: 0, stallStreak: 0 };
	}

	const coolStreak = mode.coolStreak + 1;

	if (coolStreak < mode.recoveryPolls) {
		return { ...mode, hotStreak: 0, coolStreak, stallStreak: 0 };
	}

	return {
		...mode,
		level: mode.level - 1,
		hotStreak: 0,
		coolStreak: 0,
		stallStreak: 0,
		lastMove: "up",
	};
};
