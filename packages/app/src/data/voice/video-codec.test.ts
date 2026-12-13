import type { types } from "mediasoup-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	browserEncodingProbe,
	forcedScreenCodec,
	H264_HIGH_CANDIDATE,
	layersFor,
	pickScreenCodec,
	probeContentType,
	SCREEN_CODEC_CANDIDATES,
	screenBitrateCodec,
	screenCandidatesAfter,
	screenHintFor,
	sendableVideoCodecs,
	type VideoEncodingProbe,
} from "./video-codec";

const codec = (
	mimeType: string,
	parameters: Record<string, unknown> = {},
): types.RtpCodecCapability => {
	return {
		kind: mimeType.startsWith("audio") ? "audio" : "video",
		mimeType,
		clockRate: mimeType.startsWith("audio") ? 48000 : 90000,
		preferredPayloadType: 100,
		parameters,
	};
};

const VP8 = codec("video/VP8");
const VP9 = codec("video/VP9", { "profile-id": 0 });
const H264 = codec("video/H264", { "profile-level-id": "42e028" });
const RTX = codec("video/rtx", { apt: 101 });
const OPUS = codec("audio/opus");

const TARGET = { width: 1920, height: 1080, framerate: 30, bitrate: 4_500_000 };

const probeWith = (
	table: Record<string, { supported: boolean; powerEfficient: boolean }>,
): VideoEncodingProbe => {
	return async (contentType) => table[contentType.split(";")[0] as string];
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("sendableVideoCodecs", () => {
	it("prefers the send capabilities and drops audio and rtx", () => {
		expect(
			sendableVideoCodecs({
				rtpCapabilities: { codecs: [VP8] },
				sendRtpCapabilities: { codecs: [OPUS, VP9, RTX, VP8] },
			}),
		).toEqual([VP9, VP8]);

		expect(sendableVideoCodecs({ rtpCapabilities: { codecs: [VP8] } })).toEqual(
			[VP8],
		);
	});
});

describe("layersFor", () => {
	it("adds temporal layers for VP8 and VP9 on Chromium only", () => {
		expect(layersFor("video/VP8", "Chrome111")).toBe("L1T3");
		expect(layersFor("video/vp9", "Chrome111")).toBe("L2T3_KEY");
		expect(layersFor("video/av1", "Chrome111")).toBe("L1T3");
		expect(layersFor("video/h264", "Chrome111")).toBeUndefined();
		expect(layersFor("video/vp8", "Safari12")).toBeUndefined();
		expect(layersFor("video/vp8", "Firefox120")).toBeUndefined();
		expect(layersFor("video/vp8", undefined)).toBeUndefined();
	});

	it("keeps VP9 to one spatial layer for a detail hint", () => {
		expect(layersFor("video/vp9", "Chrome111", true)).toBe("L1T3");
		expect(layersFor("video/vp8", "Chrome111", true)).toBe("L1T3");
		expect(layersFor("video/vp9", "Safari12", true)).toBeUndefined();
	});
});

describe("screenCandidatesAfter", () => {
	it("drops only AV1 when AV1 fails", () => {
		expect(screenCandidatesAfter("video/AV1", SCREEN_CODEC_CANDIDATES)).toEqual(
			["video/vp9", H264_HIGH_CANDIDATE, "video/h264", "video/vp8"],
		);
	});

	it("drops only the High profile when it fails", () => {
		expect(
			screenCandidatesAfter(H264_HIGH_CANDIDATE, SCREEN_CODEC_CANDIDATES),
		).toEqual(["video/av1", "video/vp9", "video/h264", "video/vp8"]);
	});

	it("goes straight to VP8 when another codec fails", () => {
		expect(screenCandidatesAfter("video/vp9", SCREEN_CODEC_CANDIDATES)).toEqual(
			["video/vp8"],
		);

		expect(screenCandidatesAfter("video/vp8", ["video/vp8"])).toEqual([
			"video/vp8",
		]);
	});
});

describe("screenBitrateCodec", () => {
	it("keeps the full bitrate for a sender with two spatial layers", () => {
		expect(
			screenBitrateCodec({
				mimeType: "video/vp9",
				scalabilityMode: "L2T3_KEY",
			}),
		).toBeUndefined();

		expect(
			screenBitrateCodec({ mimeType: "video/vp9", scalabilityMode: "L1T3" }),
		).toBe("video/vp9");
	});
});

describe("screenHintFor", () => {
	it("swaps detail for motion on a spatial SVC sender", () => {
		expect(screenHintFor("detail", "L2T3_KEY")).toBe("motion");
		expect(screenHintFor("detail", "L1T3")).toBe("detail");
		expect(screenHintFor("detail", undefined)).toBe("detail");
		expect(screenHintFor("motion", "L2T3_KEY")).toBe("motion");
	});
});

describe("pickScreenCodec", () => {
	it("lists AV1 first, then VP9, both H264 profiles and VP8", () => {
		expect(SCREEN_CODEC_CANDIDATES).toEqual([
			"video/av1",
			"video/vp9",
			H264_HIGH_CANDIDATE,
			"video/h264",
			"video/vp8",
		]);
	});

	it("sends VP9 with spatial and temporal layers when H264 is unavailable", async () => {
		const probe = vi.fn(
			probeWith({
				"video/vp9": { supported: true, powerEfficient: false },
				"video/h264": { supported: false, powerEfficient: false },
				"video/vp8": { supported: true, powerEfficient: false },
			}),
		);

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Chrome111",
				target: TARGET,
				probe,
			}),
		).toEqual({
			codec: VP9,
			candidate: "video/vp9",
			mimeType: "video/vp9",
			scalabilityMode: "L2T3_KEY",
			powerEfficient: false,
			probes: [
				{ mimeType: "video/vp9", supported: true, powerEfficient: false },
				{ mimeType: "video/h264", supported: false, powerEfficient: false },
				{ mimeType: "video/vp8", supported: true, powerEfficient: false },
			],
		});

		expect(probe).toHaveBeenCalledWith("video/vp9", TARGET, "L2T3_KEY");

		expect(probe).toHaveBeenCalledWith(
			"video/h264;profile-level-id=42e028",
			TARGET,
			undefined,
		);

		expect(probe).toHaveBeenCalledWith("video/vp8", TARGET, "L1T3");
	});

	it("sends H264 when VP9 has no hardware encoder", async () => {
		const hardware = probeWith({
			"video/vp9": { supported: true, powerEfficient: false },
			"video/h264": { supported: true, powerEfficient: true },
			"video/vp8": { supported: true, powerEfficient: false },
		});

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Chrome111",
				target: TARGET,
				probe: hardware,
			}),
		).toEqual({
			codec: H264,
			candidate: "video/h264",
			mimeType: "video/h264",
			powerEfficient: true,
			probes: expect.any(Array),
		});

		const software = probeWith({
			"video/vp9": { supported: true, powerEfficient: false },
			"video/h264": { supported: true, powerEfficient: false },
			"video/vp8": { supported: true, powerEfficient: false },
		});

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Chrome111",
				target: TARGET,
				probe: software,
			}),
		).toEqual({
			codec: H264,
			candidate: "video/h264",
			mimeType: "video/h264",
			powerEfficient: false,
			probes: expect.any(Array),
		});

		const neither = probeWith({
			"video/vp9": { supported: false, powerEfficient: false },
			"video/h264": { supported: false, powerEfficient: false },
			"video/vp8": { supported: true, powerEfficient: false },
		});

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Chrome111",
				target: TARGET,
				probe: neither,
			}),
		).toMatchObject({ codec: VP8, scalabilityMode: "L1T3" });
	});

	it("falls back to VP8 when the probe cannot confirm VP9", async () => {
		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Safari12",
				target: TARGET,
				probe: async () => undefined,
			}),
		).toEqual({
			codec: VP8,
			candidate: "video/vp8",
			mimeType: "video/vp8",
			probes: [
				{ mimeType: "video/vp9" },
				{ mimeType: "video/h264" },
				{ mimeType: "video/vp8" },
			],
		});
	});

	it("sends the only listed codec without probing", async () => {
		const probe = vi.fn<VideoEncodingProbe>();

		expect(
			await pickScreenCodec({
				codecs: [VP8],
				handlerName: "Chrome111",
				target: TARGET,
				probe,
			}),
		).toEqual({
			codec: VP8,
			candidate: "video/vp8",
			mimeType: "video/vp8",
			scalabilityMode: "L1T3",
		});

		expect(probe).not.toHaveBeenCalled();
	});

	it("leaves the codec to mediasoup when the device lists none", async () => {
		expect(
			await pickScreenCodec({
				codecs: [],
				handlerName: "Safari12",
				target: TARGET,
				probe: vi.fn(),
			}),
		).toEqual({ mimeType: "video/vp8" });
	});

	it("prefers a power efficient encoder", async () => {
		const probe = vi.fn(
			probeWith({
				"video/h264": { supported: true, powerEfficient: true },
				"video/vp9": { supported: true, powerEfficient: false },
				"video/vp8": { supported: true, powerEfficient: false },
			}),
		);

		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, H264],
			handlerName: "Chrome111",
			target: TARGET,
			probe,
			candidates: ["video/vp9", "video/h264", "video/vp8"],
		});

		expect(choice).toEqual({
			codec: H264,
			candidate: "video/h264",
			mimeType: "video/h264",
			powerEfficient: true,
			probes: expect.any(Array),
		});

		expect(probe).toHaveBeenCalledWith("video/vp9", TARGET, "L2T3_KEY");

		expect(probe).toHaveBeenCalledWith(
			"video/h264;profile-level-id=42e028",
			TARGET,
			undefined,
		);
	});

	it("probes and sends VP9 with one spatial layer for a detail hint", async () => {
		const probe = vi.fn(
			probeWith({
				"video/vp9": { supported: true, powerEfficient: false },
				"video/vp8": { supported: true, powerEfficient: false },
			}),
		);

		const choice = await pickScreenCodec({
			codecs: [VP8, VP9],
			handlerName: "Chrome111",
			target: TARGET,
			probe,
			candidates: ["video/vp9", "video/vp8"],
			detail: true,
		});

		expect(choice).toEqual(
			expect.objectContaining({
				mimeType: "video/vp9",
				scalabilityMode: "L1T3",
			}),
		);

		expect(probe).toHaveBeenCalledWith("video/vp9", TARGET, "L1T3");
	});

	it("sends AV1 without layers when only that reaches the hardware encoder", async () => {
		const AV1 = codec("video/AV1");

		const probe = vi.fn<VideoEncodingProbe>(async (contentType, _, mode) => {
			return contentType === "video/av1"
				? { supported: true, powerEfficient: mode === undefined }
				: { supported: true, powerEfficient: false };
		});

		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, AV1],
			handlerName: "Chrome111",
			target: TARGET,
			probe,
			candidates: ["video/av1", "video/vp9", "video/vp8"],
		});

		expect(choice).toEqual({
			codec: AV1,
			candidate: "video/av1",
			mimeType: "video/av1",
			powerEfficient: true,
			probes: [
				{
					mimeType: "video/av1",
					supported: true,
					powerEfficient: true,
					unlayered: true,
				},
				{ mimeType: "video/vp9", supported: true, powerEfficient: false },
				{ mimeType: "video/vp8", supported: true, powerEfficient: false },
			],
		});

		expect(probe).toHaveBeenCalledWith("video/av1", TARGET, "L1T3");
		expect(probe).toHaveBeenCalledWith("video/av1", TARGET, undefined);
	});

	it("keeps the layers when the unlayered probe is software too", async () => {
		const AV1 = codec("video/AV1");

		const probe = vi.fn(
			probeWith({
				"video/av1": { supported: true, powerEfficient: false },
				"video/vp9": { supported: true, powerEfficient: false },
				"video/vp8": { supported: true, powerEfficient: false },
			}),
		);

		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, AV1],
			handlerName: "Chrome111",
			target: TARGET,
			probe,
			candidates: ["video/av1", "video/vp9", "video/vp8"],
		});

		expect(choice).toMatchObject({
			codec: VP9,
			scalabilityMode: "L2T3_KEY",
		});

		expect(choice.probes).not.toContainEqual(
			expect.objectContaining({ unlayered: true }),
		);
	});

	it("falls back to H264, then VP9, then VP8, when nothing is power efficient", async () => {
		const software = probeWith({
			"video/h264": { supported: true, powerEfficient: false },
			"video/vp9": { supported: true, powerEfficient: false },
			"video/vp8": { supported: true, powerEfficient: false },
		});

		const candidates = ["video/h264", "video/vp9", "video/vp8"];

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9, H264],
				handlerName: "Chrome111",
				target: TARGET,
				probe: software,
				candidates,
			}),
		).toMatchObject({ codec: H264, mimeType: "video/h264" });

		expect(
			await pickScreenCodec({
				codecs: [VP8, VP9],
				handlerName: "Chrome111",
				target: TARGET,
				probe: software,
				candidates,
			}),
		).toMatchObject({ codec: VP9, scalabilityMode: "L2T3_KEY" });

		expect(
			await pickScreenCodec({
				codecs: [VP8, H264],
				handlerName: "Safari12",
				target: TARGET,
				probe: async () => undefined,
				candidates,
			}),
		).toMatchObject({ codec: VP8, mimeType: "video/vp8" });
	});
});

describe("browserEncodingProbe", () => {
	it("asks MediaCapabilities about a WebRTC encoder", async () => {
		const encodingInfo = vi.fn(async () => ({
			supported: true,
			powerEfficient: true,
			smooth: true,
		}));

		vi.stubGlobal("navigator", { mediaCapabilities: { encodingInfo } });

		expect(await browserEncodingProbe("video/VP9", TARGET, "L1T3")).toEqual({
			supported: true,
			powerEfficient: true,
		});

		expect(encodingInfo).toHaveBeenCalledWith({
			type: "webrtc",
			video: {
				contentType: "video/VP9",
				width: 1920,
				height: 1080,
				bitrate: 4_500_000,
				framerate: 30,
				scalabilityMode: "L1T3",
			},
		});
	});

	it("reports nothing when the probe is missing or fails", async () => {
		vi.stubGlobal("navigator", {});

		expect(await browserEncodingProbe("video/VP8", TARGET, undefined)).toBe(
			undefined,
		);

		vi.stubGlobal("navigator", {
			mediaCapabilities: {
				encodingInfo: async () => {
					throw new TypeError("unsupported");
				},
			},
		});

		expect(await browserEncodingProbe("video/VP8", TARGET, undefined)).toBe(
			undefined,
		);
	});
});

describe("probeContentType", () => {
	it("names the H.264 profile so the probe sees the hardware encoder", () => {
		expect(
			probeContentType({
				kind: "video",
				mimeType: "video/H264",
				clockRate: 90000,
				preferredPayloadType: 100,
				parameters: {
					"profile-level-id": "42001f",
					"packetization-mode": 1,
					"level-asymmetry-allowed": 1,
				},
			}),
		).toBe(
			"video/h264;level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f",
		);
	});

	it("sends other codecs as a bare type", () => {
		expect(
			probeContentType({
				kind: "video",
				mimeType: "video/VP9",
				clockRate: 90000,
				preferredPayloadType: 100,
				parameters: { "profile-id": 0 },
			}),
		).toBe("video/vp9");
	});
});

describe("pickScreenCodec with the High profile", () => {
	const HIGH = codec("video/H264", { "profile-level-id": "640028" });
	const target = { width: 2560, height: 1440, framerate: 60, bitrate: 17e6 };

	const hardwareH264: VideoEncodingProbe = async (contentType) => {
		return {
			supported: true,
			powerEfficient: contentType.startsWith("video/h264"),
		};
	};

	it("prefers the High profile on a Chromium sender with a hardware encoder", async () => {
		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, H264, HIGH],
			handlerName: "Chrome111",
			target,
			probe: hardwareH264,
		});

		expect(choice.codec).toBe(HIGH);
		expect(choice.candidate).toBe(H264_HIGH_CANDIDATE);
		expect(choice.mimeType).toBe("video/h264");
	});

	it("uses the Baseline codec once the High profile is ruled out", async () => {
		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, H264, HIGH],
			handlerName: "Chrome111",
			target,
			probe: hardwareH264,
			candidates: screenCandidatesAfter(
				H264_HIGH_CANDIDATE,
				SCREEN_CODEC_CANDIDATES,
			),
		});

		expect(choice.codec).toBe(H264);
		expect(choice.candidate).toBe("video/h264");
	});

	it("keeps other senders on the Baseline codec", async () => {
		const choice = await pickScreenCodec({
			codecs: [VP8, VP9, H264, HIGH],
			handlerName: "Safari12",
			target,
			probe: hardwareH264,
		});

		expect(choice.codec).toBe(H264);
	});

	it("falls back to the Baseline codec in software", async () => {
		const choice = await pickScreenCodec({
			codecs: [VP8, H264, HIGH],
			handlerName: "Chrome111",
			target,
			probe: async () => ({ supported: true, powerEfficient: false }),
		});

		expect(choice.codec).toBe(H264);
	});
});

describe("forcedScreenCodec", () => {
	const HIGH = codec("video/H264", { "profile-level-id": "640028" });

	it("returns the codec with layers for the forced candidate", () => {
		const choice = forcedScreenCodec({
			codecs: [VP8, VP9, H264],
			handlerName: "Chrome111",
			candidate: "video/vp9",
		});

		expect(choice?.codec).toBe(VP9);
		expect(choice?.mimeType).toBe("video/vp9");
		expect(choice?.scalabilityMode).toBe(layersFor("video/vp9", "Chrome111"));
	});

	it("tells the High profile apart from Baseline", () => {
		const high = forcedScreenCodec({
			codecs: [H264, HIGH],
			handlerName: "Chrome111",
			candidate: H264_HIGH_CANDIDATE,
		});

		const baseline = forcedScreenCodec({
			codecs: [H264, HIGH],
			handlerName: "Chrome111",
			candidate: "video/h264",
		});

		expect(high?.codec).toBe(HIGH);
		expect(baseline?.codec).toBe(H264);
	});

	it("returns nothing when the device can't send the candidate", () => {
		expect(
			forcedScreenCodec({
				codecs: [VP8],
				handlerName: "Chrome111",
				candidate: "video/av1",
			}),
		).toBeUndefined();
	});

	it("returns nothing for the High profile outside Chromium", () => {
		expect(
			forcedScreenCodec({
				codecs: [H264, HIGH],
				handlerName: "Safari12",
				candidate: H264_HIGH_CANDIDATE,
			}),
		).toBeUndefined();
	});
});
