import type { types } from "mediasoup-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VoiceEngine } from "./engine";
import {
	connect,
	DEFS,
	FakeDevice,
	FakeStream,
	FakeTrack,
	type FakeTransport,
	PEER,
	pending,
	reply,
	setup,
	VIEWER,
} from "./engine-fakes";
import { latestVideoStats } from "./video-stats";

const VP8 = {
	kind: "video",
	mimeType: "video/VP8",
	clockRate: 90000,
	preferredPayloadType: 96,
	parameters: {},
} as const;

const VP9 = {
	kind: "video",
	mimeType: "video/VP9",
	clockRate: 90000,
	preferredPayloadType: 98,
	parameters: { "profile-id": 0 },
} as const;

const TRANSPORT_STATS = new Map<string, Record<string, unknown>>([
	["t", { id: "t", type: "transport", selectedCandidatePairId: "pair" }],
	[
		"pair",
		{
			id: "pair",
			type: "candidate-pair",
			localCandidateId: "local",
			currentRoundTripTime: 0.045,
			availableOutgoingBitrate: 3_500_000,
		},
	],
	[
		"local",
		{
			id: "local",
			type: "local-candidate",
			protocol: "udp",
			candidateType: "srflx",
		},
	],
]);

const SCREEN_STATS = new Map<string, Record<string, unknown>>([
	[
		"out",
		{
			id: "out",
			type: "outbound-rtp",
			kind: "video",
			codecId: "codec",
			frameWidth: 1920,
			frameHeight: 1080,
			framesPerSecond: 4,
			bytesSent: 100,
			timestamp: 1,
			qualityLimitationReason: "cpu",
		},
	],
	["codec", { id: "codec", type: "codec", mimeType: "video/VP8" }],
	[
		"src",
		{ id: "src", type: "media-source", kind: "video", framesPerSecond: 30 },
	],
]);

const AV1 = {
	kind: "video",
	mimeType: "video/AV1",
	clockRate: 90000,
	preferredPayloadType: 100,
	parameters: {},
} as const;

const STALLED_STATS = new Map<string, Record<string, unknown>>([
	[
		"out",
		{
			id: "out",
			type: "outbound-rtp",
			kind: "video",
			codecId: "codec",
			bytesSent: 0,
			keyFramesEncoded: 0,
			timestamp: 1,
			qualityLimitationReason: "none",
		},
	],
	["codec", { id: "codec", type: "codec", mimeType: "video/VP9" }],
	[
		"src",
		{ id: "src", type: "media-source", kind: "video", framesPerSecond: 24 },
	],
]);

type Produced = {
	encodings?: RTCRtpEncodingParameters[];
	codec?: types.RtpCodecCapability;
	onRtpSender?: (sender: RTCRtpSender) => void;
	appData: { source: string };
};

class ChromiumDevice extends FakeDevice {
	handlerName = "Chrome111";
	sendRtpCapabilities: { codecs: types.RtpCodecCapability[] };
	produced: Produced[] = [];
	rejectSimulcast = false;
	screenStats = SCREEN_STATS;
	applied: RTCRtpSendParameters[] = [];
	constructor(codecs: types.RtpCodecCapability[] = [VP8]) {
		super();
		this.sendRtpCapabilities = { codecs };
	}
	createSendTransport(options: { id: string }): FakeTransport {
		const transport = super.createSendTransport(options);

		transport.getStats = async () => TRANSPORT_STATS;

		const produce = transport.produce.bind(transport);

		transport.produce = async (input) => {
			this.produced.push(input as unknown as Produced);

			const encodings = (input as unknown as Produced).encodings ?? [];

			if (this.rejectSimulcast && encodings.length > 1) {
				throw new DOMException("no simulcast", "OperationError");
			}

			const producer = await produce(input);

			return Object.assign(producer, {
				getStats: async () => this.screenStats,
				rtpSender: {
					getParameters: () => ({
						encodings: encodings.map((encoding) => ({ ...encoding })),
					}),
					setParameters: async (params: RTCRtpSendParameters) => {
						this.applied.push(params);
					},
				},
			});
		};

		return transport;
	}
}

let running: VoiceEngine[] = [];

beforeEach(() => {
	vi.stubGlobal("MediaStream", FakeStream);
});

afterEach(() => {
	for (const engine of running) engine.dispose();

	running = [];
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe("screen share encoding", () => {
	it("sends VP8 with temporal layers, presets degradation and samples stats", async () => {
		const device = new ChromiumDevice();

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
		});

		running.push(harness.engine);
		vi.useFakeTimers({ shouldAdvanceTime: true });

		const { socket } = await connect(harness);

		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 60 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		const screen = device.produced.find(
			(entry) => entry.appData.source === "screen",
		);

		expect(screen?.codec).toEqual(VP8);

		expect(screen?.encodings).toEqual([
			expect.objectContaining({
				scaleResolutionDownBy: 2,
				maxFramerate: 60,
				scalabilityMode: "L1T3",
			}),
			expect.objectContaining({
				scaleResolutionDownBy: 1,
				maxFramerate: 60,
				scalabilityMode: "L1T3",
			}),
		]);

		const setParameters = vi.fn(async () => {});

		screen?.onRtpSender?.({
			getParameters: () => ({ encodings: [{}] }),
			setParameters,
		} as unknown as RTCRtpSender);

		expect(setParameters).toHaveBeenCalledWith(
			expect.objectContaining({ degradationPreference: "maintain-resolution" }),
		);

		await vi.advanceTimersByTimeAsync(2_100);

		await vi.waitFor(() =>
			expect(latestVideoStats()).toEqual([
				expect.objectContaining({
					direction: "send",
					source: "screen",
					fps: 4,
					captureFps: 30,
					limitation: "cpu",
				}),
			]),
		);

		harness.engine.stop();
		expect(latestVideoStats()).toEqual([]);
	});

	it("sends VP9 in one spatial layer for sharp text at 30 fps", async () => {
		const device = new ChromiumDevice([VP8, VP9]);

		const probe = vi.fn(async (mimeType: string) => ({
			supported: true,
			powerEfficient: mimeType === "video/h264",
		}));

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
			probeVideoEncoding: probe,
		});

		running.push(harness.engine);
		vi.useFakeTimers({ shouldAdvanceTime: true });

		const { socket } = await connect(harness);

		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);
		expect(video.contentHint).toBe("detail");

		const screen = device.produced.find(
			(entry) => entry.appData.source === "screen",
		);

		expect(screen?.codec).toEqual(VP9);

		expect(screen?.encodings).toEqual([
			expect.objectContaining({
				maxFramerate: 30,
				scalabilityMode: "L1T3",
			}),
		]);

		const setParameters = vi.fn(async () => {});

		screen?.onRtpSender?.({
			getParameters: () => ({ encodings: [{}] }),
			setParameters,
		} as unknown as RTCRtpSender);

		expect(setParameters).toHaveBeenCalledWith(
			expect.objectContaining({ degradationPreference: "maintain-resolution" }),
		);

		await vi.advanceTimersByTimeAsync(2_100);

		await vi.waitFor(() =>
			expect(latestVideoStats()).toEqual([
				expect.objectContaining({
					direction: "send",
					source: "screen",
					protocol: "udp",
					candidateType: "srflx",
					relayed: false,
					rtt: 45,
					availableBitrate: 3_500_000,
				}),
			]),
		);
	});

	it("sends the screen again in VP8 once a viewer can't decode VP9", async () => {
		const device = new ChromiumDevice([VP8, VP9]);

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
			probeVideoEncoding: vi.fn(async () => ({
				supported: true,
				powerEfficient: false,
			})),
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);

		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		socket.serve({ $type: `${DEFS}codecUnsupported`, producerId: "screen-1" });

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-2",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		const closing = await pending(socket, "closeProducer");

		expect(closing).toEqual(
			expect.objectContaining({ producerId: "screen-1" }),
		);

		const screens = device.produced.filter(
			(entry) => entry.appData.source === "screen",
		);

		expect(screens.map((entry) => entry.codec?.mimeType)).toEqual([
			"video/VP9",
			"video/VP8",
		]);

		expect(video.stopped).toBe(false);

		socket.serve({ $type: `${DEFS}codecUnsupported`, producerId: "screen-2" });
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(
			device.produced.filter((entry) => entry.appData.source === "screen"),
		).toHaveLength(2);
	});

	it("drops only AV1 once a viewer can't decode it", async () => {
		const device = new ChromiumDevice([VP8, VP9, AV1]);

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
			probeVideoEncoding: vi.fn(async (mimeType: string) => ({
				supported: true,
				powerEfficient: mimeType === "video/av1",
			})),
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);
		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		socket.serve({ $type: `${DEFS}codecUnsupported`, producerId: "screen-1" });

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-2",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		await pending(socket, "closeProducer");

		const screens = device.produced.filter(
			(entry) => entry.appData.source === "screen",
		);

		expect(screens.map((entry) => entry.codec?.mimeType)).toEqual([
			"video/AV1",
			"video/VP9",
		]);

		expect(screens.map((entry) => entry.encodings?.[0]?.maxBitrate)).toEqual([
			2_925_000, 3_600_000,
		]);
	});

	it("stops encoding while no viewer watches the screen", async () => {
		const device = new ChromiumDevice();

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);
		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		const active = () => {
			return device.applied
				.at(-1)
				?.encodings.map((encoding) => encoding.active);
		};

		expect(active()).toEqual([true, true]);

		socket.serve({
			$type: `${DEFS}producerDemand`,
			producerId: "screen-1",
			maxSpatialLayer: -1,
		});

		await vi.waitFor(() => expect(active()).toEqual([false, false]));

		socket.serve({
			$type: `${DEFS}producerDemand`,
			producerId: "screen-1",
			maxSpatialLayer: 0,
		});

		await vi.waitFor(() => expect(active()).toEqual([true, false]));
	});

	it("keeps a motion hint when a VP9 SVC share drops to 30 fps", async () => {
		const device = new ChromiumDevice([VP8, VP9]);

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
			probeVideoEncoding: vi.fn(async () => ({
				supported: true,
				powerEfficient: false,
			})),
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);
		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 60 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		expect(
			device.produced.find((entry) => entry.appData.source === "screen")
				?.encodings,
		).toEqual([expect.objectContaining({ scalabilityMode: "L2T3_KEY" })]);

		harness.engine.applyScreenQuality({ resolution: "1080", framerate: 30 });

		expect(video.contentHint).toBe("motion");
	});

	it("sends the screen again in VP8 when the encoder sends no frames", async () => {
		const device = new ChromiumDevice([VP8, VP9]);

		device.screenStats = STALLED_STATS;

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
			probeVideoEncoding: vi.fn(async () => ({
				supported: true,
				powerEfficient: false,
			})),
		});

		running.push(harness.engine);
		vi.useFakeTimers({ shouldAdvanceTime: true });

		const { socket } = await connect(harness);
		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		await vi.advanceTimersByTimeAsync(2_100 * 2);

		expect(
			device.produced.filter((entry) => entry.appData.source === "screen"),
		).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(2_100);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-2",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		const closing = await pending(socket, "closeProducer");

		expect(closing).toEqual(
			expect.objectContaining({ producerId: "screen-1" }),
		);

		expect(
			device.produced
				.filter((entry) => entry.appData.source === "screen")
				.map((entry) => entry.codec?.mimeType),
		).toEqual(["video/VP9", "video/VP8"]);

		expect(video.stopped).toBe(false);
	});
});

const shareFor = (harness: ReturnType<typeof setup>) => {
	return harness.engine.shareScreen(
		{
			video: new FakeTrack("video") as unknown as MediaStreamTrack,
			audio: null,
			release() {},
		},
		{ resolution: "1080", framerate: 30 },
	);
};

describe("simulcast", () => {
	it("sends the camera in three layers with a motion hint", async () => {
		const device = new ChromiumDevice();
		const camTrack = new FakeTrack("video");

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);

		harness.getUserMedia.mockImplementationOnce(
			async () => new FakeStream([camTrack]) as unknown as MediaStream,
		);

		const turningOn = harness.engine.setCamera(true);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "cam-1",
			did: VIEWER,
			kind: "video",
			source: "camera",
		});

		expect(await turningOn).toBe(true);
		expect(camTrack.contentHint).toBe("motion");

		const cam = device.produced.find((entry) => entry.appData.source === "cam");

		expect(cam?.encodings).toEqual([
			{ scaleResolutionDownBy: 4, maxBitrate: 150_000, maxFramerate: 15 },
			{ scaleResolutionDownBy: 2, maxBitrate: 500_000, maxFramerate: 30 },
			{ scaleResolutionDownBy: 1, maxBitrate: 1_500_000, maxFramerate: 30 },
		]);
	});

	it("falls back to one layer when the browser rejects simulcast", async () => {
		const device = new ChromiumDevice();

		device.rejectSimulcast = true;

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);

		const sharing = shareFor(harness);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		const screens = device.produced.filter(
			(entry) => entry.appData.source === "screen",
		);

		expect(screens.map((entry) => entry.encodings?.length)).toEqual([2, 1]);
		expect(harness.notices).toEqual([]);
	});
});

describe("viewer layer preferences", () => {
	const consumePeerCamera = async (socket: Parameters<typeof reply>[0]) => {
		socket.serve({
			$type: `${DEFS}producerInfo`,
			producerId: "peer-cam",
			did: PEER,
			kind: "video",
			source: "camera",
		});

		await reply(socket, "consume", {
			$type: `${DEFS}consumerOptions`,
			id: "consumer-cam",
			producerId: "peer-cam",
			kind: "video",
			rtpParameters: { codecs: [] },
		});

		await reply(socket, "resumeConsumer", { $type: `${DEFS}ack` });
	};

	const consumePeerScreen = async (socket: Parameters<typeof reply>[0]) => {
		socket.serve({
			$type: `${DEFS}producerInfo`,
			producerId: "peer-screen",
			did: PEER,
			kind: "video",
			source: "screen",
		});

		await reply(socket, "consume", {
			$type: `${DEFS}consumerOptions`,
			id: "consumer-screen",
			producerId: "peer-screen",
			kind: "video",
			rtpParameters: { codecs: [] },
		});

		await reply(socket, "resumeConsumer", { $type: `${DEFS}ack` });
	};

	it("sends a debounced, deduplicated preference for the tile's consumer", async () => {
		const harness = setup();

		running.push(harness.engine);

		const { socket } = await connect(harness);

		await consumePeerCamera(socket);

		harness.engine.reportTileView(`p:${PEER}`, { height: 900, visible: true });
		harness.engine.reportTileView(`p:${PEER}`, { height: 88, visible: true });

		const first = await reply(socket, "setConsumerPreference", {
			$type: `${DEFS}ack`,
		});

		expect(first).toEqual({
			$type: `${DEFS}setConsumerPreference`,
			consumerId: "consumer-cam",
			spatialLayer: 0,
			temporalLayer: 1,
			paused: false,
		});

		harness.engine.reportTileView(`p:${PEER}`, { height: 90, visible: true });
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(socket.sent.slice(socket.answered)).toEqual([]);

		harness.engine.reportTileView(`p:${PEER}`, { height: 90, visible: false });
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(socket.sent.slice(socket.answered)).toEqual([]);
	});

	it("keeps a hidden camera on the lowest layer", async () => {
		const harness = setup();

		running.push(harness.engine);

		const { socket } = await connect(harness);

		await consumePeerCamera(socket);

		harness.engine.reportTileView(`p:${PEER}`, { height: 400, visible: true });
		await reply(socket, "setConsumerPreference", { $type: `${DEFS}ack` });

		harness.engine.reportTileView(`p:${PEER}`, { height: 0, visible: false });

		const hidden = await reply(socket, "setConsumerPreference", {
			$type: `${DEFS}ack`,
		});

		expect(hidden).toMatchObject({
			spatialLayer: 0,
			temporalLayer: 1,
			paused: false,
		});
	});

	it("unpauses a hidden tile without waiting for the debounce", async () => {
		const harness = setup();

		running.push(harness.engine);

		const { socket } = await connect(harness);

		await consumePeerScreen(socket);

		harness.engine.reportTileView(`s:${PEER}`, { height: 400, visible: true });
		await reply(socket, "setConsumerPreference", { $type: `${DEFS}ack` });

		harness.engine.reportTileView(`s:${PEER}`, { height: 0, visible: false });

		const paused = await reply(socket, "setConsumerPreference", {
			$type: `${DEFS}ack`,
		});

		expect(paused).toMatchObject({ paused: true });

		harness.engine.reportTileView(`s:${PEER}`, { height: 400, visible: true });
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(socket.sent.slice(socket.answered)).toMatchObject([
			{
				$type: `${DEFS}setConsumerPreference`,
				consumerId: "consumer-screen",
				paused: false,
			},
		]);
	});

	it("stops sending preferences once the server does not know the frame", async () => {
		const harness = setup();

		running.push(harness.engine);

		const { socket } = await connect(harness);

		await consumePeerCamera(socket);

		harness.engine.reportTileView(`p:${PEER}`, { height: 400, visible: true });

		await reply(socket, "setConsumerPreference", {
			$type: `${DEFS}error`,
			error: "InvalidFrame",
			message: "unrecognised frame type",
		});

		harness.engine.reportTileView(`p:${PEER}`, { height: 900, visible: true });
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(socket.sent.slice(socket.answered)).toEqual([]);
		expect(harness.notices).toEqual([]);
		expect(harness.engine.connection().state).toBe("connected");
	});

	it("ignores tiles with no matching consumer", async () => {
		const harness = setup();

		running.push(harness.engine);

		const { socket } = await connect(harness);

		harness.engine.reportTileView(`s:${PEER}`, { height: 400, visible: true });
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(socket.sent.slice(socket.answered)).toEqual([]);
	});
});

describe("own producers", () => {
	it("keeps the local capture as the preview when its producer is announced back", async () => {
		const device = new ChromiumDevice();

		const harness = setup({
			createDevice: () => device as unknown as types.Device,
		});

		running.push(harness.engine);

		const { socket } = await connect(harness);
		const video = new FakeTrack("video");

		const sharing = harness.engine.shareScreen(
			{
				video: video as unknown as MediaStreamTrack,
				audio: null,
				release() {},
			},
			{ resolution: "1080", framerate: 30 },
		);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		const announce = {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			kind: "video",
			source: "screen",
		};

		socket.serve({ ...announce, did: PEER });
		socket.serve({ ...announce, did: VIEWER });
		await new Promise((resolve) => setTimeout(resolve, 20));

		expect(
			socket.sent.filter((frame) => frame.$type === `${DEFS}consume`),
		).toEqual([]);

		const screens = harness.engine
			.videos()
			.filter((entry) => entry.source === "screen");

		expect(screens).toHaveLength(1);
		expect(screens[0]).toMatchObject({ did: VIEWER, local: true });
		expect(screens[0]?.stream.getVideoTracks()).toEqual([video]);
	});
});
