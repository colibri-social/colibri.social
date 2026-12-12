import { describe, expect, it } from "vitest";
import {
	type CallSignal,
	createCallHealth,
	SCREEN_RECEIVE_GRACE_MS,
} from "./call-health";
import type { VideoStatsSample } from "./video-stats";

const setup = () => {
	const signals: CallSignal[] = [];
	const clock = { at: 1_000 };

	const health = createCallHealth({
		report: (signal) => signals.push(signal),
		context: () => ({ "voice.node": "node-a" }),
		now: () => clock.at,
	});

	const flush = async () => {
		await Promise.resolve();
		await Promise.resolve();
	};

	return { signals, clock, health, flush };
};

const received = (
	overrides: Partial<VideoStatsSample> = {},
): VideoStatsSample => {
	return {
		id: "consumer-1",
		direction: "recv",
		source: "screen",
		...overrides,
	};
};

describe("call health", () => {
	it("reports each problem once per call with the call context", async () => {
		const { signals, health, flush } = setup();

		health.start();
		health.problem("voice ice failed", { tags: { "voice.transport": "send" } });
		health.problem("voice ice failed");
		await flush();

		expect(signals).toHaveLength(1);
		expect(signals[0]?.name).toBe("voice ice failed");

		expect(signals[0]?.tags).toEqual({
			"voice.node": "node-a",
			"voice.transport": "send",
		});
	});

	it("keeps a problem that arrives with evidence still loading", async () => {
		const { signals, health, flush } = setup();

		health.start();

		health.problem(
			"voice ice failed",
			Promise.resolve({ details: { local: ["host/udp"] } }),
		);

		health.end();
		await flush();

		expect(signals.map((signal) => signal.name).sort()).toEqual([
			"voice call summary",
			"voice ice failed",
		]);
	});

	it("ignores problems outside a call", async () => {
		const { signals, health, flush } = setup();

		health.problem("voice mic unavailable");
		await flush();

		expect(signals).toEqual([]);
	});

	it("sends no summary for a healthy call", () => {
		const { signals, health } = setup();

		health.start();
		health.connected("send");
		health.connected("recv");
		health.end();

		expect(signals).toEqual([]);
	});

	it("sends a summary after a call with a problem", async () => {
		const { signals, clock, health, flush } = setup();

		health.start();
		health.connected("recv");

		health.video(
			[
				{
					id: "producer-1",
					direction: "send",
					source: "screen",
					fps: 30,
					bitrate: 2_000_000,
				},
			],
			() => true,
		);

		health.problem("voice mic unavailable");
		clock.at += 42_000;
		health.end();
		await flush();

		const summary = signals.find(
			(signal) => signal.name === "voice call summary",
		);

		expect(summary?.tags["call.send_connected"]).toBe("false");
		expect(summary?.tags["call.recv_connected"]).toBe("true");

		expect(summary?.details).toMatchObject({
			problems: ["voice mic unavailable"],
			callSeconds: 42,
			screenSentPeakFps: 30,
		});
	});

	it("reports a watched screen that decodes no frames after the grace period", async () => {
		const { signals, clock, health, flush } = setup();

		health.start();
		health.video([received({ bitrate: 900_000 })], () => true);
		clock.at += SCREEN_RECEIVE_GRACE_MS;
		health.video([received({ fps: 0, bitrate: 900_000 })], () => true);
		await flush();

		expect(signals[0]?.name).toBe("screen received no frames");
		expect(signals[0]?.tags["screen.bytes_arrived"]).toBe("true");
	});

	it("leaves a screen alone once it shows frames", async () => {
		const { signals, clock, health, flush } = setup();

		health.start();
		health.video([received({ fps: 24 })], () => true);
		clock.at += SCREEN_RECEIVE_GRACE_MS;
		health.video([received({ fps: 0 })], () => true);
		await flush();

		expect(signals).toEqual([]);
	});

	it("restarts the grace period while a screen is not watched", async () => {
		const { signals, clock, health, flush } = setup();

		health.start();
		health.video([received()], () => true);
		clock.at += SCREEN_RECEIVE_GRACE_MS / 2;
		health.video([received()], () => false);
		clock.at += SCREEN_RECEIVE_GRACE_MS / 2;
		health.video([received()], () => true);
		await flush();

		expect(signals).toEqual([]);
	});
});
