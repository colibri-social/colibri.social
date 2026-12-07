import type { VideoStatsSample } from "./video-stats";

export type SenderLoad = {
	level: number;
	cpuStreak: number;
	clearStreak: number;
	recoveryPolls: number;
	lastMove: "down" | "up" | null;
};

export type SenderTuning = {
	framerateScale: number;
	maxSpatialLayer: number;
	resolutionScale?: number;
	demandLayer?: number;
};

const CPU_STREAK_TO_STEP_DOWN = 2;

export const BASE_RECOVERY_POLLS = 8;

export const MAX_RECOVERY_POLLS = 60;

const REDUCED_FRAMERATE_SCALE = 0.5;

const MIN_REDUCED_FRAMERATE = 8;

const DELIVERED_FRAMERATE_FLOOR = 0.6;

const MIN_OVERLOAD_CAPTURE_FPS = 10;

const UNUSED_BANDWIDTH_SHARE = 0.5;

export const INITIAL_SENDER_LOAD: SenderLoad = {
	level: 0,
	cpuStreak: 0,
	clearStreak: 0,
	recoveryPolls: BASE_RECOVERY_POLLS,
	lastMove: null,
};

const maxLoadLevel = (spatialLayers: number): number => {
	return spatialLayers > 1 ? 2 : 1;
};

type LoadSample = Pick<
	VideoStatsSample,
	"limitation" | "fps" | "captureFps" | "bitrate" | "availableBitrate"
>;

const bandwidthBound = (sample: LoadSample): boolean => {
	if (sample.limitation !== "bandwidth") return false;

	const { bitrate, availableBitrate } = sample;

	return (
		bitrate === undefined ||
		availableBitrate === undefined ||
		bitrate >= availableBitrate * UNUSED_BANDWIDTH_SHARE
	);
};

const overloaded = (
	sample: LoadSample,
	framerateCap: number | undefined,
): boolean => {
	if (sample.limitation === "cpu") return true;

	const { fps, captureFps } = sample;

	if (fps === undefined || captureFps === undefined) return false;
	if (bandwidthBound(sample)) return false;

	const expected = Math.min(captureFps, framerateCap ?? captureFps);

	return (
		expected >= MIN_OVERLOAD_CAPTURE_FPS &&
		fps < expected * DELIVERED_FRAMERATE_FLOOR
	);
};

export const stepSenderLoad = (
	load: SenderLoad,
	sample: LoadSample | undefined,
	spatialLayers: number,
	framerateCap?: number,
): SenderLoad => {
	if (!sample) return load;

	const ceiling = maxLoadLevel(spatialLayers);

	if (overloaded(sample, framerateCap)) {
		const cpuStreak = load.cpuStreak + 1;

		if (cpuStreak < CPU_STREAK_TO_STEP_DOWN || load.level >= ceiling) {
			return { ...load, cpuStreak, clearStreak: 0 };
		}

		return {
			level: load.level + 1,
			cpuStreak: 0,
			clearStreak: 0,
			recoveryPolls:
				load.lastMove === "up"
					? Math.min(load.recoveryPolls * 2, MAX_RECOVERY_POLLS)
					: load.recoveryPolls,
			lastMove: "down",
		};
	}

	if (load.level === 0) {
		return load.cpuStreak === 0 && load.clearStreak === 0
			? load
			: { ...load, cpuStreak: 0, clearStreak: 0 };
	}

	const clearStreak = load.clearStreak + 1;

	if (clearStreak < load.recoveryPolls) {
		return { ...load, cpuStreak: 0, clearStreak };
	}

	return {
		...load,
		level: load.level - 1,
		cpuStreak: 0,
		clearStreak: 0,
		lastMove: "up",
	};
};

export const ENCODER_STALL_POLLS = 3;

export const stepEncoderStall = (
	streak: number,
	sample: Pick<VideoStatsSample, "captureFps" | "keyFrames"> | undefined,
): number => {
	if (!sample) return streak;

	const capturing = (sample.captureFps ?? 0) > 0;

	return capturing && sample.keyFrames === 0 ? streak + 1 : 0;
};

export const tuningFor = (
	level: number,
	spatialLayers: number,
): SenderTuning => {
	const top = Math.max(0, spatialLayers - 1);

	return {
		framerateScale: level >= 1 ? REDUCED_FRAMERATE_SCALE : 1,
		maxSpatialLayer: level >= 2 && top > 0 ? top - 1 : top,
	};
};

export const NO_DEMAND = -1;

const watched = (
	index: number,
	layers: number,
	demandLayer: number | undefined,
): boolean => {
	if (demandLayer === undefined) return true;
	if (demandLayer <= NO_DEMAND) return false;

	return layers === 1 || index <= demandLayer;
};

export const framerateCapOf = (
	encodings: readonly RTCRtpEncodingParameters[],
): number | undefined => {
	const caps = encodings
		.filter((encoding) => encoding.active !== false)
		.map((encoding) => encoding.maxFramerate)
		.filter((framerate): framerate is number => framerate !== undefined);

	return caps.length > 0 ? Math.max(...caps) : undefined;
};

export const tunedEncodings = (
	base: readonly RTCRtpEncodingParameters[],
	tuning: SenderTuning,
): RTCRtpEncodingParameters[] => {
	return base.map((encoding, index) => {
		const framerate = encoding.maxFramerate;

		const maxFramerate =
			framerate === undefined || tuning.framerateScale >= 1
				? framerate
				: Math.min(
						framerate,
						Math.max(
							MIN_REDUCED_FRAMERATE,
							Math.round(framerate * tuning.framerateScale),
						),
					);

		const scale = tuning.resolutionScale ?? 1;

		return {
			...encoding,
			...(maxFramerate === undefined ? {} : { maxFramerate }),
			...(scale === 1 && encoding.scaleResolutionDownBy === undefined
				? {}
				: {
						scaleResolutionDownBy:
							(encoding.scaleResolutionDownBy ?? 1) * scale,
					}),
			active:
				index <= tuning.maxSpatialLayer &&
				watched(index, base.length, tuning.demandLayer),
		};
	});
};
