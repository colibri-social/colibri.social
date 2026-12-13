import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { types } from "mediasoup-client";

const log = createLogger("voice");

export const SCREEN_SCALABILITY_MODE = "L1T3";

export const SCREEN_SVC_SCALABILITY_MODE = "L2T3_KEY";

export const H264_HIGH_CANDIDATE = "video/h264;profile=high";

export const SCREEN_CODEC_CANDIDATES: readonly string[] = [
	"video/av1",
	"video/vp9",
	H264_HIGH_CANDIDATE,
	"video/h264",
	"video/vp8",
];

const LAYERED_MIME_TYPES = new Set(["video/vp8", "video/vp9", "video/av1"]);

const SVC_MIME_TYPES = new Set(["video/vp9"]);

const SIMULCAST_MIME_TYPES = new Set(["video/vp8", "video/h264"]);

export const supportsSimulcast = (mimeType: string): boolean => {
	return SIMULCAST_MIME_TYPES.has(mimeType.toLowerCase());
};

const LAYERED_HANDLERS = new Set(["Chrome111"]);

export type VideoEncodingTarget = {
	width: number;
	height: number;
	framerate: number;
	bitrate: number;
};

type VideoEncodingSupport = {
	supported: boolean;
	powerEfficient: boolean;
};

export type VideoEncodingProbe = (
	mimeType: string,
	target: VideoEncodingTarget,
	scalabilityMode: string | undefined,
) => Promise<VideoEncodingSupport | undefined>;

export type CodecProbe = {
	mimeType: string;
	supported?: boolean;
	powerEfficient?: boolean;
	unlayered?: boolean;
};

export type ScreenCodecChoice = {
	codec?: types.RtpCodecCapability;
	mimeType: string;
	candidate?: string;
	scalabilityMode?: string;
	powerEfficient?: boolean;
	probes?: readonly CodecProbe[];
};

type MediaCapabilitiesLike = {
	encodingInfo(config: unknown): Promise<VideoEncodingSupport>;
};

export const browserEncodingProbe: VideoEncodingProbe = async (
	mimeType,
	target,
	scalabilityMode,
) => {
	const capabilities =
		typeof navigator === "undefined"
			? undefined
			: (navigator as Navigator & { mediaCapabilities?: MediaCapabilitiesLike })
					.mediaCapabilities;

	if (!capabilities?.encodingInfo) return undefined;

	try {
		const info = await capabilities.encodingInfo({
			type: "webrtc",
			video: {
				contentType: mimeType,
				width: target.width,
				height: target.height,
				bitrate: target.bitrate,
				framerate: target.framerate,
				...(scalabilityMode ? { scalabilityMode } : {}),
			},
		});

		return {
			supported: !!info.supported,
			powerEfficient: !!info.powerEfficient,
		};
	} catch (error) {
		log.debug("encoder capability probe failed", {
			mimeType,
			code: classifyThrown(error).code,
		});

		return undefined;
	}
};

const mimeOf = (codec: types.RtpCodecCapability) => {
	return codec.mimeType.toLowerCase();
};

const candidateOf = (codec: types.RtpCodecCapability): string => {
	const mimeType = mimeOf(codec);
	const profile = String(codec.parameters?.["profile-level-id"] ?? "");

	return mimeType === "video/h264" && profile.toLowerCase().startsWith("64")
		? H264_HIGH_CANDIDATE
		: mimeType;
};

const sendsHighProfile = (handlerName: string | undefined): boolean => {
	return !!handlerName?.startsWith("Chrome");
};

export const probeContentType = (codec: types.RtpCodecCapability): string => {
	const mimeType = mimeOf(codec);

	if (mimeType !== "video/h264") return mimeType;

	const parameters = Object.entries(codec.parameters ?? {})
		.map(([key, value]) => `${key}=${String(value)}`)
		.sort();

	return [mimeType, ...parameters].join(";");
};

export const sendableVideoCodecs = (
	device: Pick<types.Device, "rtpCapabilities"> & {
		sendRtpCapabilities?: types.RtpCapabilities;
	},
): types.RtpCodecCapability[] => {
	const caps = device.sendRtpCapabilities ?? device.rtpCapabilities;

	return (caps?.codecs ?? []).filter(
		(codec) => codec.kind === "video" && mimeOf(codec) !== "video/rtx",
	);
};

export const layersFor = (
	mimeType: string,
	handlerName: string | undefined,
	detail = false,
): string | undefined => {
	return handlerName &&
		LAYERED_HANDLERS.has(handlerName) &&
		LAYERED_MIME_TYPES.has(mimeType.toLowerCase())
		? SVC_MIME_TYPES.has(mimeType.toLowerCase()) && !detail
			? SCREEN_SVC_SCALABILITY_MODE
			: SCREEN_SCALABILITY_MODE
		: undefined;
};

export const screenCandidatesAfter = (
	failed: string,
	candidates: readonly string[],
): readonly string[] => {
	const narrowed = ["video/av1", H264_HIGH_CANDIDATE];
	const candidate = failed.toLowerCase();

	return narrowed.includes(candidate)
		? candidates.filter((entry) => entry !== candidate)
		: ["video/vp8"];
};

export const screenBitrateCodec = (
	choice: Pick<ScreenCodecChoice, "mimeType" | "scalabilityMode">,
): string | undefined => {
	return choice.scalabilityMode === SCREEN_SVC_SCALABILITY_MODE
		? undefined
		: choice.mimeType;
};

export const screenHintFor = (
	hint: string,
	scalabilityMode: string | undefined,
): string => {
	return hint === "detail" && scalabilityMode === SCREEN_SVC_SCALABILITY_MODE
		? "motion"
		: hint;
};

export const forcedScreenCodec = (input: {
	codecs: readonly types.RtpCodecCapability[];
	handlerName: string | undefined;
	candidate: string;
	detail?: boolean;
}): ScreenCodecChoice | undefined => {
	const candidate = input.candidate.toLowerCase();

	if (
		candidate === H264_HIGH_CANDIDATE &&
		!sendsHighProfile(input.handlerName)
	) {
		return undefined;
	}

	const codec = input.codecs.find((entry) => candidateOf(entry) === candidate);

	if (!codec) return undefined;

	const mimeType = mimeOf(codec);
	const scalabilityMode = layersFor(mimeType, input.handlerName, input.detail);

	return {
		codec,
		candidate,
		mimeType,
		...(scalabilityMode ? { scalabilityMode } : {}),
	};
};

export const pickScreenCodec = async (input: {
	codecs: readonly types.RtpCodecCapability[];
	handlerName: string | undefined;
	target: VideoEncodingTarget;
	probe: VideoEncodingProbe;
	candidates?: readonly string[];
	detail?: boolean;
}): Promise<ScreenCodecChoice> => {
	const candidates = input.candidates ?? SCREEN_CODEC_CANDIDATES;

	const available = candidates
		.filter(
			(candidate) =>
				candidate !== H264_HIGH_CANDIDATE ||
				sendsHighProfile(input.handlerName),
		)
		.map((candidate) =>
			input.codecs.find((codec) => candidateOf(codec) === candidate),
		)
		.filter((codec): codec is types.RtpCodecCapability => !!codec);

	const layersOf = (codec: types.RtpCodecCapability) => {
		return layersFor(mimeOf(codec), input.handlerName, input.detail);
	};

	const choose = (
		codec: types.RtpCodecCapability | undefined,
		powerEfficient?: boolean,
		unlayered = false,
	): ScreenCodecChoice => {
		const mimeType = codec ? mimeOf(codec) : "video/vp8";

		const scalabilityMode = unlayered
			? undefined
			: layersFor(mimeType, input.handlerName, input.detail);

		return {
			...(codec ? { codec, candidate: candidateOf(codec) } : {}),
			mimeType,
			...(scalabilityMode ? { scalabilityMode } : {}),
			...(powerEfficient === undefined ? {} : { powerEfficient }),
		};
	};

	if (available.length <= 1) return choose(available[0]);

	const probeCodec = async (codec: types.RtpCodecCapability) => {
		const scalabilityMode = layersOf(codec);
		const contentType = probeContentType(codec);

		const support = await input.probe(
			contentType,
			input.target,
			scalabilityMode,
		);

		if (!scalabilityMode || support?.powerEfficient) {
			return { codec, support, unlayered: false };
		}

		const plain = await input.probe(contentType, input.target, undefined);

		return plain?.supported && plain.powerEfficient
			? { codec, support: plain, unlayered: true }
			: { codec, support, unlayered: false };
	};

	const probed = await Promise.all(available.map(probeCodec));

	const probes = probed.map(({ codec, support, unlayered }) => ({
		mimeType: mimeOf(codec),
		...(support
			? {
					supported: support.supported,
					powerEfficient: support.powerEfficient,
				}
			: {}),
		...(unlayered ? { unlayered } : {}),
	}));

	const efficient = probed.find(
		(entry) => entry.support?.supported && entry.support.powerEfficient,
	);

	if (efficient) {
		return {
			...choose(efficient.codec, true, efficient.unlayered),
			probes,
		};
	}

	const supported = (candidate: string) => {
		return probed.find(
			(entry) =>
				candidateOf(entry.codec) === candidate && entry.support?.supported,
		);
	};

	const fallback =
		supported("video/h264") ??
		supported("video/vp9") ??
		probed.find((entry) => mimeOf(entry.codec) === "video/vp8") ??
		probed[0];

	return {
		...choose(fallback?.codec, fallback?.support?.powerEfficient),
		probes,
	};
};
