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
	pending,
	reply,
	setup,
	VIEWER,
} from "./engine-fakes";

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

type Produced = {
	codec?: types.RtpCodecCapability;
	appData: { source: string };
};

class ChromiumDevice extends FakeDevice {
	handlerName = "Chrome111";
	sendRtpCapabilities: { codecs: types.RtpCodecCapability[] };
	produced: Produced[] = [];

	constructor(codecs: types.RtpCodecCapability[]) {
		super();
		this.sendRtpCapabilities = { codecs };
	}

	createSendTransport(options: { id: string }): FakeTransport {
		const transport = super.createSendTransport(options);
		const produce = transport.produce.bind(transport);

		transport.produce = async (input) => {
			this.produced.push(input as unknown as Produced);

			return produce(input);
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
	vi.unstubAllGlobals();
});

const forcedHarness = (codecs: types.RtpCodecCapability[], forced: string) => {
	const device = new ChromiumDevice(codecs);
	const probe = vi.fn(async () => ({ supported: true, powerEfficient: true }));

	const harness = setup({
		createDevice: () => device as unknown as types.Device,
		probeVideoEncoding: probe,
		screenCodec: () => forced,
	});

	running.push(harness.engine);

	return { device, probe, harness };
};

const share = (engine: VoiceEngine, video: FakeTrack) => {
	return engine.shareScreen(
		{
			video: video as unknown as MediaStreamTrack,
			audio: null,
			release() {},
		},
		{ resolution: "1080", framerate: 30 },
	);
};

const screens = (device: ChromiumDevice) => {
	return device.produced.filter((entry) => entry.appData.source === "screen");
};

describe("forced screen codec", () => {
	it("sends the forced codec without probing", async () => {
		const { device, probe, harness } = forcedHarness([VP8, VP9], "video/vp8");
		const { socket } = await connect(harness);
		const sharing = share(harness.engine, new FakeTrack("video"));

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);
		expect(probe).not.toHaveBeenCalled();

		expect(screens(device).map((entry) => entry.codec?.mimeType)).toEqual([
			"video/VP8",
		]);
	});

	it("fails the share when the device can't send the forced codec", async () => {
		const { device, harness } = forcedHarness([VP8], "video/av1");

		await connect(harness);

		const video = new FakeTrack("video");

		expect(await share(harness.engine, video)).toBe(false);
		expect(screens(device)).toEqual([]);
		expect(video.stopped).toBe(true);
		expect(harness.engine.screenSharing()).toBe(false);
		expect(harness.notices).toContain("screenCodecFailed");
	});

	it("stops the share when a viewer can't decode the forced codec", async () => {
		const { device, harness } = forcedHarness([VP8, VP9], "video/vp9");
		const { socket } = await connect(harness);
		const video = new FakeTrack("video");
		const sharing = share(harness.engine, video);

		await reply(socket, "produce", {
			$type: `${DEFS}producerInfo`,
			producerId: "screen-1",
			did: VIEWER,
			kind: "video",
			source: "screen",
		});

		expect(await sharing).toBe(true);

		socket.serve({ $type: `${DEFS}codecUnsupported`, producerId: "screen-1" });

		const closing = await pending(socket, "closeProducer");

		expect(closing).toEqual(
			expect.objectContaining({ producerId: "screen-1" }),
		);

		expect(screens(device)).toHaveLength(1);
		expect(video.stopped).toBe(true);
		expect(harness.engine.screenSharing()).toBe(false);
		expect(harness.notices).toContain("screenCodecFailed");
	});
});
