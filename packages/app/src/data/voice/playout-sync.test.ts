import { describe, expect, it } from "vitest";
import {
	applyPlayoutDelay,
	INITIAL_PLAYOUT_SYNC,
	isAudible,
	MAX_PLAYOUT_DELAY_MS,
	type PlayoutSync,
	stepPlayoutSync,
} from "./playout-sync";

const run = (
	sync: PlayoutSync,
	audioAheadMs: number | undefined,
	polls: number,
): PlayoutSync => {
	let next = sync;

	for (let poll = 0; poll < polls; poll += 1) {
		next = stepPlayoutSync(next, audioAheadMs);
	}

	return next;
};

describe("stepPlayoutSync", () => {
	it("waits for three readings before it moves", () => {
		const sync = run(INITIAL_PLAYOUT_SYNC, 200, 2);

		expect(sync.audioDelayMs).toBe(0);
		expect(sync.videoDelayMs).toBe(0);
	});

	it("delays the sound when it runs ahead of the picture", () => {
		const sync = run(INITIAL_PLAYOUT_SYNC, 200, 3);

		expect(sync.audioDelayMs).toBe(160);
		expect(sync.videoDelayMs).toBe(0);
	});

	it("delays the picture when the sound runs behind", () => {
		const sync = run(INITIAL_PLAYOUT_SYNC, -150, 3);

		expect(sync.audioDelayMs).toBe(0);
		expect(sync.videoDelayMs).toBe(120);
	});

	it("leaves a small offset alone", () => {
		expect(run(INITIAL_PLAYOUT_SYNC, 30, 9)).toEqual(INITIAL_PLAYOUT_SYNC);
	});

	it("ignores a single outlier", () => {
		let sync = stepPlayoutSync(INITIAL_PLAYOUT_SYNC, 10);

		sync = stepPlayoutSync(sync, 900);
		sync = stepPlayoutSync(sync, -5);

		expect(sync).toEqual(INITIAL_PLAYOUT_SYNC);
	});

	it("takes sound delay back before it delays the picture", () => {
		const ahead = run(INITIAL_PLAYOUT_SYNC, 200, 3);
		const behind = run(ahead, -100, 3);

		expect(behind.audioDelayMs).toBe(80);
		expect(behind.videoDelayMs).toBe(0);
	});

	it("keeps accumulating while the offset stays", () => {
		expect(run(INITIAL_PLAYOUT_SYNC, 100, 6).audioDelayMs).toBe(160);
	});

	it("caps the delay", () => {
		const sync = run(INITIAL_PLAYOUT_SYNC, 500, 30);

		expect(sync.audioDelayMs).toBe(MAX_PLAYOUT_DELAY_MS);
	});

	it("skips a poll without a reading", () => {
		expect(run(INITIAL_PLAYOUT_SYNC, undefined, 5)).toBe(INITIAL_PLAYOUT_SYNC);
	});
});

describe("applyPlayoutDelay", () => {
	it("sets the jitter buffer target", () => {
		const receiver = { jitterBufferTarget: null as number | null };

		expect(applyPlayoutDelay(receiver, 120)).toBe(true);
		expect(receiver.jitterBufferTarget).toBe(120);
	});

	it("clears the target when no delay is needed", () => {
		const receiver = { jitterBufferTarget: 120 as number | null };

		applyPlayoutDelay(receiver, 0);

		expect(receiver.jitterBufferTarget).toBeNull();
	});

	it("reports a receiver without the property", () => {
		expect(applyPlayoutDelay({}, 120)).toBe(false);
		expect(applyPlayoutDelay(undefined, 120)).toBe(false);
	});
});

describe("isAudible", () => {
	it("treats silence and a missing level as inaudible", () => {
		expect(isAudible(undefined)).toBe(false);
		expect(isAudible(0)).toBe(false);
		expect(isAudible(0.0005)).toBe(false);
	});

	it("accepts quiet sound", () => {
		expect(isAudible(0.01)).toBe(true);
	});
});
