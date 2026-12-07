import { describe, expect, it } from "vitest";
import {
	BASE_RECOVERY_POLLS,
	framerateCapOf,
	INITIAL_SENDER_LOAD,
	MAX_RECOVERY_POLLS,
	type SenderLoad,
	stepEncoderStall,
	stepSenderLoad,
	tunedEncodings,
	tuningFor,
} from "./sender-load";
import { readVideoStats, type StatsLike } from "./video-stats";

const outbound = (
	qualityLimitationReason: string,
	framesPerSecond = 28,
	captureFps = 30,
) => {
	const stats: StatsLike = new Map(
		[
			{
				id: "out",
				type: "outbound-rtp",
				kind: "video",
				frameWidth: 1280,
				frameHeight: 720,
				framesPerSecond,
				bytesSent: 1_000,
				timestamp: 1,
				qualityLimitationReason,
			},
			{
				id: "src",
				type: "media-source",
				kind: "video",
				framesPerSecond: captureFps,
			},
		].map((stat) => [stat.id, stat]),
	);

	return readVideoStats(
		stats,
		{ id: "cam-1", direction: "send", source: "cam" },
		undefined,
	).sample;
};

const CPU = outbound("cpu");
const CLEAR = outbound("none");
const BANDWIDTH = outbound("bandwidth");

const run = (
	samples: readonly (typeof CPU | undefined)[],
	layers = 3,
	start: SenderLoad = INITIAL_SENDER_LOAD,
) => {
	return samples.reduce(
		(load, sample) => stepSenderLoad(load, sample, layers),
		start,
	);
};

describe("stepSenderLoad", () => {
	it("ignores a single cpu limited poll", () => {
		expect(run([CPU]).level).toBe(0);
		expect(run([CPU, CLEAR, CPU]).level).toBe(0);
	});

	it("lowers the frame rate after sustained cpu limits, then the top layer", () => {
		expect(run([CPU, CPU]).level).toBe(1);
		expect(run([CPU, CPU, CPU, CPU]).level).toBe(2);
		expect(run([CPU, CPU, CPU, CPU, CPU, CPU]).level).toBe(2);
	});

	it("stops at the frame rate step for a single layer stream", () => {
		expect(run([CPU, CPU, CPU, CPU], 1).level).toBe(1);
	});

	it("leaves bandwidth limits and missing samples to the network", () => {
		expect(run([BANDWIDTH, BANDWIDTH, BANDWIDTH]).level).toBe(0);

		const loaded = run([CPU, CPU]);

		expect(stepSenderLoad(loaded, undefined, 3)).toBe(loaded);
	});

	it("treats a sender that delivers few of its captured frames as loaded", () => {
		const behind = {
			...outbound("bandwidth", 22, 58),
			bitrate: 1_430_000,
			availableBitrate: 8_360_000,
		};

		expect(run([behind, behind]).level).toBe(1);

		expect(
			run([outbound("none", 22, 58), outbound("none", 22, 58)]).level,
		).toBe(1);
	});

	it("leaves dropped frames to the network when the link is full", () => {
		const full = {
			...outbound("bandwidth", 10, 30),
			bitrate: 900_000,
			availableBitrate: 1_000_000,
		};

		expect(run([full, full, full]).level).toBe(0);
	});

	it("measures delivered frames against the reduced frame rate", () => {
		const halved = outbound("none", 14, 30);
		const loaded = run([CPU, CPU]);

		expect(stepSenderLoad(loaded, halved, 3, 15).cpuStreak).toBe(0);
		expect(stepSenderLoad(loaded, halved, 3).cpuStreak).toBe(1);
	});

	it("steps back up one level after the recovery window", () => {
		const loaded = run([CPU, CPU, CPU, CPU]);
		const clear = Array.from({ length: BASE_RECOVERY_POLLS }, () => CLEAR);

		expect(run(clear.slice(1), 3, loaded).level).toBe(2);
		expect(run(clear, 3, loaded).level).toBe(1);
		expect(run([...clear, ...clear], 3, loaded).level).toBe(0);
	});

	it("waits longer each time the load returns right after a step up", () => {
		const clear = Array.from({ length: BASE_RECOVERY_POLLS }, () => CLEAR);
		const bounced = run([CPU, CPU, ...clear, CPU, CPU]);

		expect(bounced).toMatchObject({
			level: 1,
			recoveryPolls: BASE_RECOVERY_POLLS * 2,
		});

		const capped = Array.from({ length: 6 }).reduce<SenderLoad>(
			(load) =>
				run([...clear, ...clear, ...clear, ...clear, CPU, CPU], 3, load),
			bounced,
		);

		expect(capped.recoveryPolls).toBe(MAX_RECOVERY_POLLS);
	});
});

describe("stepEncoderStall", () => {
	it("counts polls that capture frames but encode no key frame", () => {
		expect(stepEncoderStall(0, { captureFps: 24, keyFrames: 0 })).toBe(1);
		expect(stepEncoderStall(2, { captureFps: 24, keyFrames: 0 })).toBe(3);
	});

	it("resets once a key frame is encoded or capture stops", () => {
		expect(stepEncoderStall(2, { captureFps: 24, keyFrames: 1 })).toBe(0);
		expect(stepEncoderStall(2, { captureFps: 0, keyFrames: 0 })).toBe(0);
		expect(stepEncoderStall(2, { captureFps: 24 })).toBe(0);
	});

	it("keeps the streak when no sample arrived", () => {
		expect(stepEncoderStall(2, undefined)).toBe(2);
	});
});

describe("tunedEncodings", () => {
	const base: RTCRtpEncodingParameters[] = [
		{ scaleResolutionDownBy: 4, maxBitrate: 150_000, maxFramerate: 15 },
		{ scaleResolutionDownBy: 2, maxBitrate: 500_000, maxFramerate: 30 },
		{ scaleResolutionDownBy: 1, maxBitrate: 1_500_000, maxFramerate: 30 },
	];

	it("sends every layer at full rate when unloaded", () => {
		expect(tunedEncodings(base, tuningFor(0, 3))).toEqual(
			base.map((encoding) => ({ ...encoding, active: true })),
		);
	});

	it("halves the frame rate with a floor", () => {
		expect(
			tunedEncodings(base, tuningFor(1, 3)).map(
				(encoding) => encoding.maxFramerate,
			),
		).toEqual([8, 15, 15]);
	});

	it("turns off the top layer at the second level", () => {
		expect(
			tunedEncodings(base, tuningFor(2, 3)).map((encoding) => encoding.active),
		).toEqual([true, true, false]);

		expect(
			tunedEncodings([base[2]], tuningFor(2, 1)).map(
				(encoding) => encoding.active,
			),
		).toEqual([true]);
	});

	it("divides every layer's resolution by the motion scale", () => {
		const tuning = { ...tuningFor(0, 3), resolutionScale: 1.5 };

		expect(
			tunedEncodings(base, tuning).map(
				(encoding) => encoding.scaleResolutionDownBy,
			),
		).toEqual([6, 3, 1.5]);

		expect(
			tunedEncodings([{ maxBitrate: 1_000 }], tuning)[0]?.scaleResolutionDownBy,
		).toBe(1.5);
	});

	it("keeps only the layers viewers watch, and the ones below them", () => {
		const active = (demandLayer: number) => {
			return tunedEncodings(base, { ...tuningFor(0, 3), demandLayer }).map(
				(encoding) => encoding.active,
			);
		};

		expect(active(2)).toEqual([true, true, true]);
		expect(active(0)).toEqual([true, false, false]);
		expect(active(-1)).toEqual([false, false, false]);
	});

	it("keeps a single encoding on for any watched layer", () => {
		const single = [{ maxBitrate: 1_000, scalabilityMode: "L2T3_KEY" }];

		const active = (demandLayer: number) => {
			return tunedEncodings(single, { ...tuningFor(0, 1), demandLayer })[0]
				?.active;
		};

		expect(active(0)).toBe(true);
		expect(active(-1)).toBe(false);
	});

	it("never turns on a layer the encoder load has switched off", () => {
		expect(
			tunedEncodings(base, { ...tuningFor(2, 3), demandLayer: 2 }).map(
				(encoding) => encoding.active,
			),
		).toEqual([true, true, false]);
	});

	it("leaves a single unscaled layer without a resolution divisor", () => {
		expect(tunedEncodings([{ maxBitrate: 1_000 }], tuningFor(0, 1))).toEqual([
			{ maxBitrate: 1_000, active: true },
		]);
	});
});

describe("framerateCapOf", () => {
	it("reads the highest frame rate among active layers", () => {
		expect(
			framerateCapOf([
				{ maxFramerate: 15, active: true },
				{ maxFramerate: 60, active: false },
				{ maxFramerate: 30 },
			]),
		).toBe(30);
	});

	it("has no cap when no layer sets one", () => {
		expect(framerateCapOf([{ maxBitrate: 1_000 }])).toBeUndefined();
	});
});
