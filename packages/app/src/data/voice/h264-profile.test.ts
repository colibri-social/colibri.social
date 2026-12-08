import type { types } from "mediasoup-client";
import { describe, expect, it } from "vitest";
import {
	profileSwapsFor,
	asRouterProfiles as restore,
	sendsPlainBaseline,
	withHardwareProfiles as swap,
} from "./h264-profile";

const h264 = (profile: string, mode = 1) => {
	return {
		kind: "video" as const,
		mimeType: "video/H264",
		clockRate: 90000,
		parameters: {
			"level-asymmetry-allowed": 1,
			"packetization-mode": mode,
			"profile-level-id": profile,
		},
	};
};

const vp8 = { kind: "video" as const, mimeType: "video/VP8", clockRate: 90000 };

const BOTH = profileSwapsFor({
	codecs: [vp8, h264("42e01f"), h264("640c1f")],
} as types.RtpCapabilities);

const withHardwareProfiles = (router: types.RtpCapabilities) => {
	return swap(router, profileSwapsFor(router));
};

const asRouterProfiles = <T extends { codecs?: { mimeType: string }[] }>(
	value: T,
): T => {
	return restore(value, BOTH);
};

const chromium = [
	{
		mimeType: "video/H264",
		sdpFmtpLine:
			"level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42001f",
	},
	{
		mimeType: "video/H264",
		sdpFmtpLine:
			"level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
	},
];

const safari = [
	{
		mimeType: "video/H264",
		sdpFmtpLine:
			"level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f",
	},
	{
		mimeType: "video/H264",
		sdpFmtpLine:
			"level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640c1f",
	},
];

describe("sendsPlainBaseline", () => {
	it("holds for a Chromium sender that lists plain Baseline", () => {
		expect(sendsPlainBaseline("Chrome111", chromium)).toBe(true);
	});

	it("fails for a sender without plain Baseline", () => {
		expect(sendsPlainBaseline("Chrome111", safari)).toBe(false);
	});

	it("fails for other handlers and for no handler", () => {
		expect(sendsPlainBaseline("Safari12", chromium)).toBe(false);
		expect(sendsPlainBaseline("Firefox120", chromium)).toBe(false);
		expect(sendsPlainBaseline(undefined, chromium)).toBe(false);
	});
});

describe("withHardwareProfiles", () => {
	it("offers Constrained Baseline as plain Baseline at the same level", () => {
		const router = {
			codecs: [vp8, h264("42e01f"), h264("42E034", 0), h264("640032")],
		} as types.RtpCapabilities;

		const swapped = withHardwareProfiles(router);

		expect(
			swapped.codecs?.map((codec) => codec.parameters?.["profile-level-id"]),
		).toEqual([undefined, "42001f", "420034", "640032"]);

		expect(swapped.codecs?.[1]?.parameters?.["packetization-mode"]).toBe(1);
		expect(router.codecs?.[1]?.parameters?.["profile-level-id"]).toBe("42e01f");
	});

	it("returns the same capabilities when nothing is Constrained Baseline", () => {
		const router = { codecs: [vp8, h264("640032")] } as types.RtpCapabilities;

		expect(withHardwareProfiles(router)).toBe(router);
	});
});

describe("asRouterProfiles", () => {
	it("restores the profile the router knows", () => {
		const router = {
			codecs: [vp8, h264("42e01f"), h264("4d001f")],
		} as types.RtpCapabilities;

		expect(asRouterProfiles(withHardwareProfiles(router))).toEqual(router);
	});

	it("rewrites the codecs of send parameters and keeps the rest", () => {
		const parameters = {
			mid: "2",
			codecs: [{ ...h264("42001f"), payloadType: 109 }],
			encodings: [{ ssrc: 1 }],
		};

		const restored = asRouterProfiles(parameters);

		expect(restored.codecs[0]?.parameters["profile-level-id"]).toBe("42e01f");
		expect(restored.codecs[0]?.payloadType).toBe(109);
		expect(restored.encodings).toBe(parameters.encodings);
	});
});

describe("the High profile", () => {
	const router = {
		codecs: [vp8, h264("42e028"), h264("640c28")],
	} as types.RtpCapabilities;

	it("offers Constrained High as plain High at the same level", () => {
		expect(
			withHardwareProfiles(router).codecs?.map(
				(codec) => codec.parameters?.["profile-level-id"],
			),
		).toEqual([undefined, "420028", "640028"]);
	});

	it("reports plain High back as Constrained High", () => {
		expect(asRouterProfiles(withHardwareProfiles(router))).toEqual(router);
	});

	it("relabels consumer parameters to the profile Chromium receives", () => {
		const parameters = {
			mid: "3",
			codecs: [{ ...h264("640c28"), payloadType: 112 }],
			encodings: [{ ssrc: 7 }],
		};

		const relabeled = swap(parameters, profileSwapsFor(router));

		expect(relabeled.codecs[0]?.parameters["profile-level-id"]).toBe("640028");
		expect(relabeled.codecs[0]?.payloadType).toBe(112);
		expect(relabeled.encodings).toBe(parameters.encodings);
	});

	it("leaves a router that offers plain High alone", () => {
		const plain = {
			codecs: [vp8, h264("42e028"), h264("640028")],
		} as types.RtpCapabilities;

		const swaps = profileSwapsFor(plain);
		const loaded = swap(plain, swaps);

		expect(swaps).toHaveLength(1);
		expect(loaded.codecs?.[2]?.parameters?.["profile-level-id"]).toBe("640028");
		expect(restore(loaded, swaps)).toEqual(plain);
	});
});
