import { describe, expect, it, vi } from "vitest";
import { videoSection } from "../debug-info";
import {
	formatVideoSample,
	latestVideoStats,
	publishVideoStats,
	readVideoStats,
	type StatsLike,
	withTransportStats,
} from "./video-stats";

vi.mock("@colibri-social/ui", () => ({ systemLocale: () => undefined }));

const report = (stats: Record<string, unknown>[]): StatsLike => {
	return new Map(stats.map((stat) => [stat.id as string, stat])) as StatsLike;
};

const outbound = (bytesSent: number, timestamp: number) => {
	return report([
		{
			id: "out",
			type: "outbound-rtp",
			kind: "video",
			codecId: "codec",
			frameWidth: 1920,
			frameHeight: 1080,
			framesPerSecond: 4,
			bytesSent,
			timestamp,
			qualityLimitationReason: "cpu",
			qualityLimitationDurations: {
				none: 1,
				cpu: 3,
				bandwidth: 0,
				other: 0,
			},
			encoderImplementation: "libvpx",
			powerEfficientEncoder: false,
			scalabilityMode: "L1T3",
			nackCount: 2,
			pliCount: 5,
			keyFramesEncoded: 7,
		},
		{ id: "codec", type: "codec", mimeType: "video/VP8" },
		{ id: "src", type: "media-source", kind: "video", framesPerSecond: 30 },
		{
			id: "remote",
			type: "remote-inbound-rtp",
			kind: "video",
			packetsLost: 3,
			fractionLost: 0.01,
		},
		{ id: "audio", type: "outbound-rtp", kind: "audio", bytesSent: 999 },
	]);
};

describe("readVideoStats", () => {
	it("separates capture rate, encoder rate and the limiting resource", () => {
		const base = {
			id: "screen-1",
			direction: "send" as const,
			source: "screen" as const,
			trackFps: 30,
		};

		const first = readVideoStats(outbound(1_000_000, 10_000), base, undefined);

		expect(first.sample.bitrate).toBeUndefined();

		const second = readVideoStats(
			outbound(1_500_000, 12_000),
			base,
			first.mark,
		);

		expect(second.sample).toEqual({
			id: "screen-1",
			direction: "send",
			source: "screen",
			codec: "VP8",
			width: 1920,
			height: 1080,
			fps: 4,
			captureFps: 30,
			trackFps: 30,
			bitrate: 2_000_000,
			limitation: "cpu",
			limitationShares: { none: 25, cpu: 75 },
			implementation: "libvpx",
			powerEfficient: false,
			scalabilityMode: "L1T3",
			nackCount: 2,
			pliCount: 5,
			packetsLost: 3,
			fractionLost: 0.01,
			keyFrames: 7,
		});

		expect(formatVideoSample(second.sample)).toBe(
			"screen send | VP8 | 1920x1080 | 4 fps | capture 30 fps (track 30) | 2.00 Mbps | limit cpu (none 25%, cpu 75%) | L1T3 | encoder libvpx hw no | nack 2 pli 5 lost 3",
		);
	});

	it("averages the encoder QP over the frames since the last reading", () => {
		const base = {
			id: "screen-1",
			direction: "send" as const,
			source: "screen" as const,
		};

		const report = (qpSum: number, framesEncoded: number): StatsLike => {
			return new Map([
				[
					"out",
					{
						id: "out",
						type: "outbound-rtp",
						kind: "video",
						timestamp: framesEncoded,
						bytesSent: 0,
						qpSum,
						framesEncoded,
					},
				],
			]);
		};

		const first = readVideoStats(report(1_000, 10), base, undefined);
		const second = readVideoStats(report(7_000, 40), base, first.mark);
		const idle = readVideoStats(report(7_000, 40), base, second.mark);

		expect(first.sample.qp).toBeUndefined();
		expect(second.sample.qp).toBe(200);
		expect(idle.sample.qp).toBeUndefined();
	});

	it("adds the target frame rate and the codec probe for a screen", () => {
		const { sample } = readVideoStats(
			new Map([
				[
					"out",
					{
						id: "out",
						type: "outbound-rtp",
						kind: "video",
						frameWidth: 960,
						frameHeight: 540,
						framesPerSecond: 22,
						scalabilityMode: "L2T3_KEY",
					},
				],
			]),
			{ id: "s-1", direction: "send", source: "screen" },
			undefined,
		);

		const detailed = {
			...sample,
			targetFps: 60,
			codecProbes: [
				{ mimeType: "video/vp9", supported: true, powerEfficient: false },
				{ mimeType: "video/h264", supported: true, powerEfficient: true },
				{ mimeType: "video/av1", supported: false, powerEfficient: false },
				{ mimeType: "video/vp8" },
				{
					mimeType: "video/av1",
					supported: true,
					powerEfficient: true,
					unlayered: true,
				},
			],
		};

		expect(formatVideoSample(detailed)).toBe(
			"screen send | ? | 960x540 | 22 fps | capture ? fps (track ?) | target 60 fps | ? | limit ? | L2T3_KEY | probe vp9 sw, h264 hw, av1 no, vp8 ?, av1 hw unlayered | encoder ? hw ? | nack ? pli ? lost ?",
		);
	});

	it("adds the selected route, round trip and send estimate", () => {
		const stats = [
			{
				id: "out",
				type: "outbound-rtp",
				kind: "video",
				codecId: "codec",
				frameWidth: 1920,
				frameHeight: 1080,
				timestamp: 1,
			},
			{ id: "codec", type: "codec", mimeType: "video/VP9" },
			{
				id: "stale-remote",
				type: "remote-inbound-rtp",
				kind: "video",
				localId: "other",
				packetsLost: 90,
				fractionLost: 0.5,
			},
			{
				id: "remote",
				type: "remote-inbound-rtp",
				kind: "video",
				localId: "out",
				packetsLost: 12,
				fractionLost: 0.04,
			},
			{ id: "t", type: "transport", selectedCandidatePairId: "pair" },
			{
				id: "old-pair",
				type: "candidate-pair",
				nominated: true,
				state: "succeeded",
				localCandidateId: "host",
				currentRoundTripTime: 0.9,
			},
			{
				id: "pair",
				type: "candidate-pair",
				localCandidateId: "turn",
				currentRoundTripTime: 0.0834,
				availableOutgoingBitrate: 3_200_000,
			},
			{
				id: "host",
				type: "local-candidate",
				protocol: "udp",
				candidateType: "host",
			},
			{
				id: "turn",
				type: "local-candidate",
				protocol: "udp",
				candidateType: "relay",
				relayProtocol: "tcp",
			},
		];

		const { sample } = readVideoStats(
			report(stats),
			{ id: "screen-1", direction: "send", source: "screen" },
			undefined,
		);

		expect(sample).toMatchObject({
			codec: "VP9",
			packetsLost: 12,
			fractionLost: 0.04,
			protocol: "udp",
			candidateType: "relay",
			relayed: true,
			relayProtocol: "tcp",
			rtt: 83,
			availableBitrate: 3_200_000,
		});

		expect(formatVideoSample(sample)).toBe(
			"screen send | VP9 | 1920x1080 | ? fps | capture ? fps (track ?) | ? | limit ? | net udp relay tcp rtt 83 ms avail 3.20 Mbps loss 4% | encoder ? hw ? | nack ? pli ? lost 12",
		);
	});

	it("reads the largest active simulcast layer and sums every layer's bytes", () => {
		const layer = (
			id: string,
			frameWidth: number,
			active: boolean,
			qualityLimitationReason: string,
		) => {
			return {
				id,
				type: "outbound-rtp",
				kind: "video",
				frameWidth,
				frameHeight: frameWidth / 2,
				bytesSent: 1_000,
				timestamp: 1,
				active,
				qualityLimitationReason,
			};
		};

		const { sample, mark } = readVideoStats(
			report([
				layer("low", 320, true, "cpu"),
				layer("mid", 640, true, "cpu"),
				layer("high", 1280, false, "none"),
			]),
			{ id: "cam-1", direction: "send", source: "cam" },
			undefined,
		);

		expect(sample).toMatchObject({ width: 640, limitation: "cpu" });
		expect(mark).toEqual({ bytes: 3_000, timestamp: 1, rtpId: "mid" });
	});

	it("falls back to the nominated pair and reports a direct route", () => {
		const { sample } = readVideoStats(
			report([
				{ id: "out", type: "outbound-rtp", kind: "video", timestamp: 1 },
				{
					id: "pair",
					type: "candidate-pair",
					nominated: true,
					state: "succeeded",
					localCandidateId: "local",
					currentRoundTripTime: 0.02,
				},
				{
					id: "local",
					type: "local-candidate",
					protocol: "tcp",
					candidateType: "host",
				},
			]),
			{ id: "cam-1", direction: "send", source: "cam" },
			undefined,
		);

		expect(sample).toMatchObject({
			protocol: "tcp",
			candidateType: "host",
			relayed: false,
			rtt: 20,
		});

		expect(sample.relayProtocol).toBeUndefined();

		expect(formatVideoSample(sample)).toContain(
			"net tcp direct rtt 20 ms avail ? loss ?",
		);
	});

	it("leaves out the route for a received stream", () => {
		const { sample } = readVideoStats(
			report([
				{ id: "in", type: "inbound-rtp", kind: "video", timestamp: 1 },
				{
					id: "pair",
					type: "candidate-pair",
					selected: true,
					localCandidateId: "local",
					currentRoundTripTime: 0.02,
				},
				{ id: "local", type: "local-candidate", protocol: "udp" },
			]),
			{ id: "c-1", direction: "recv", source: "cam" },
			undefined,
		);

		expect(sample.protocol).toBeUndefined();
		expect(sample.rtt).toBeUndefined();
	});

	it("reads decoder health for a received stream", () => {
		const { sample } = readVideoStats(
			report([
				{
					id: "in",
					type: "inbound-rtp",
					kind: "video",
					codecId: "codec",
					frameWidth: 1280,
					frameHeight: 720,
					framesPerSecond: 24,
					bytesReceived: 10,
					timestamp: 1,
					decoderImplementation: "ExternalDecoder",
					powerEfficientDecoder: true,
					packetsLost: 4,
					framesDropped: 1,
					freezeCount: 2,
					keyFramesDecoded: 9,
					nackCount: 0,
					pliCount: 1,
				},
				{ id: "codec", type: "codec", mimeType: "video/VP9" },
			]),
			{ id: "c-1", direction: "recv", source: "cam", did: "did:plc:peer" },
			undefined,
		);

		expect(formatVideoSample(sample)).toBe(
			"cam recv | VP9 | 1280x720 | 24 fps | ? | decoder ExternalDecoder hw yes | nack 0 pli 1 lost 4 | dropped 1 freezes 2 keyframes 9",
		);
	});
});

describe("withTransportStats", () => {
	const collect = (stats: StatsLike) => {
		const ids: string[] = [];

		stats.forEach((stat) => {
			ids.push(stat.id ?? "");
		});

		return ids;
	};

	it("keeps a report that already names a candidate pair", async () => {
		const own = report([
			{ id: "out", type: "outbound-rtp" },
			{ id: "pair", type: "candidate-pair" },
		]);

		const readTransport = async () => {
			return report([]);
		};

		expect(await withTransportStats(own, readTransport)).toBe(own);
	});

	it("adds the transport route from the transport report", async () => {
		const merged = await withTransportStats(
			report([{ id: "out", type: "outbound-rtp" }]),
			async () =>
				report([
					{ id: "other-out", type: "outbound-rtp" },
					{ id: "t", type: "transport" },
					{ id: "pair", type: "candidate-pair" },
					{ id: "local", type: "local-candidate" },
					{ id: "remote", type: "remote-candidate" },
				]),
		);

		expect(collect(merged)).toEqual(["out", "t", "pair", "local", "remote"]);
	});

	it("keeps the report when no transport is available", async () => {
		const own = report([{ id: "out", type: "outbound-rtp" }]);

		expect(await withTransportStats(own, undefined)).toBe(own);
	});
});

describe("debug information", () => {
	it("lists the latest video samples", () => {
		const { sample } = readVideoStats(
			outbound(1, 1),
			{ id: "screen-1", direction: "send", source: "screen" },
			undefined,
		);

		publishVideoStats([sample]);
		expect(latestVideoStats()).toEqual([sample]);

		expect(videoSection()).toEqual({
			title: "Call video",
			fields: [
				{ kind: "list", label: "Streams", items: [formatVideoSample(sample)] },
			],
		});

		publishVideoStats([]);
		expect(videoSection().fields[0]).toMatchObject({ items: [] });
	});
});
