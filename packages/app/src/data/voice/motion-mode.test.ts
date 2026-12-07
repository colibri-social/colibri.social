import { describe, expect, it } from "vitest";
import {
	INITIAL_MOTION_MODE,
	MAX_MOTION_RECOVERY_POLLS,
	MOTION_RECOVERY_POLLS,
	type MotionMode,
	motionMaxLevelFor,
	motionScaleFor,
	stepMotionMode,
} from "./motion-mode";

const hot = { codec: "VP9", qp: 200, fps: 30, captureFps: 30 };
const cool = { codec: "VP9", qp: 100, fps: 30, captureFps: 30 };

const run = (
	mode: MotionMode,
	sample: Parameters<typeof stepMotionMode>[1],
	polls: number,
): MotionMode => {
	let next = mode;

	for (let poll = 0; poll < polls; poll += 1) {
		next = stepMotionMode(next, sample);
	}

	return next;
};

describe("stepMotionMode", () => {
	it("holds the resolution for a short QP spike", () => {
		expect(run(INITIAL_MOTION_MODE, hot, 2).level).toBe(0);
	});

	it("steps the resolution down after a sustained high QP", () => {
		const mode = run(INITIAL_MOTION_MODE, hot, 3);

		expect(mode.level).toBe(1);
		expect(motionScaleFor(mode)).toBe(4 / 3);
	});

	it("stops at half resolution", () => {
		const mode = run(INITIAL_MOTION_MODE, hot, 30);

		expect(mode.level).toBe(2);
		expect(motionScaleFor(mode)).toBe(2);
	});

	it("steps back up once the QP has settled long enough", () => {
		const down = run(INITIAL_MOTION_MODE, hot, 3);

		expect(run(down, cool, MOTION_RECOVERY_POLLS - 1).level).toBe(1);
		expect(run(down, cool, MOTION_RECOVERY_POLLS).level).toBe(0);
	});

	it("waits twice as long after a recovery that did not hold", () => {
		const down = run(INITIAL_MOTION_MODE, hot, 3);
		const up = run(down, cool, MOTION_RECOVERY_POLLS);
		const again = run(up, hot, 3);

		expect(again.level).toBe(1);
		expect(again.recoveryPolls).toBe(MOTION_RECOVERY_POLLS * 2);
		expect(again.recoveryPolls).toBeLessThanOrEqual(MAX_MOTION_RECOVERY_POLLS);
	});

	it("keeps its level while the QP sits between the thresholds", () => {
		const down = run(INITIAL_MOTION_MODE, hot, 3);
		const between = { ...hot, qp: 160 };

		expect(run(down, between, 200).level).toBe(1);
	});

	it("reads the thresholds of the sending codec", () => {
		const h264 = { codec: "H264", qp: 37, fps: 30, captureFps: 30 };

		expect(run(INITIAL_MOTION_MODE, h264, 3).level).toBe(1);
		expect(run(INITIAL_MOTION_MODE, { ...h264, qp: 36 }, 3).level).toBe(0);
	});

	it("does nothing without a QP reading or a known codec", () => {
		const blind = { codec: "VP9", fps: 30, captureFps: 30 };
		const unknown = { codec: "H265", qp: 255, fps: 30, captureFps: 30 };

		expect(run(INITIAL_MOTION_MODE, blind, 10)).toEqual(INITIAL_MOTION_MODE);
		expect(run(INITIAL_MOTION_MODE, unknown, 10).level).toBe(0);
		expect(run(INITIAL_MOTION_MODE, undefined, 10)).toBe(INITIAL_MOTION_MODE);
	});

	it("returns to full resolution for good when the encoder stops sending", () => {
		const down = run(INITIAL_MOTION_MODE, hot, 3);
		const stalled = { codec: "VP9", fps: 0, captureFps: 30 };
		const mode = run(down, stalled, 2);

		expect(mode.level).toBe(0);
		expect(mode.disabled).toBe(true);
		expect(run(mode, hot, 30).level).toBe(0);
	});

	it("does not read a still screen as a stalled encoder", () => {
		const down = run(INITIAL_MOTION_MODE, hot, 3);
		const still = { codec: "VP9", fps: 0, captureFps: 0 };

		expect(run(down, still, 10).disabled).toBe(false);
	});
});

describe("a share short on upload bandwidth", () => {
	it("keeps its resolution while the estimate ramps up", () => {
		const starved = { ...hot, limitation: "bandwidth" };

		expect(run(INITIAL_MOTION_MODE, starved, 20).level).toBe(0);
	});

	it("does not count starved polls toward a step", () => {
		const starved = { ...hot, limitation: "bandwidth" };
		const mode = run(run(INITIAL_MOTION_MODE, hot, 2), starved, 5);

		expect(mode.level).toBe(0);
		expect(stepMotionMode(mode, hot).level).toBe(1);
	});
});

describe("motionMaxLevelFor", () => {
	it("stops a 60 fps share one step below its resolution", () => {
		const mode = run(INITIAL_MOTION_MODE, hot, 12);

		const capped = [...Array(12)].reduce(
			(next: MotionMode) => stepMotionMode(next, hot, motionMaxLevelFor(60)),
			INITIAL_MOTION_MODE,
		);

		expect(mode.level).toBe(2);
		expect(capped.level).toBe(1);
		expect(motionScaleFor(capped)).toBe(4 / 3);
	});

	it("lets slower shares go to half resolution", () => {
		expect(motionMaxLevelFor(30)).toBe(2);
		expect(motionMaxLevelFor(15)).toBe(2);
	});
});
