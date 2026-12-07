import type { types } from "mediasoup-client";

type NativeCodec = {
	mimeType: string;
	sdpFmtpLine?: string;
};

type CodecLike = {
	mimeType: string;
	parameters?: Record<string, unknown>;
};

const H264 = "video/h264";
const PROFILE_KEY = "profile-level-id";
const CONSTRAINED_BASELINE = "42e0";
const BASELINE = "4200";
const CONSTRAINED_HIGH = "640c";
const HIGH = "6400";

export type ProfileSwaps = readonly (readonly [string, string])[];

const ROUTER_TO_HARDWARE: ProfileSwaps = [
	[CONSTRAINED_BASELINE, BASELINE],
	[CONSTRAINED_HIGH, HIGH],
];

export const NO_PROFILE_SWAPS: ProfileSwaps = [];

const profileOf = (codec: CodecLike): string => {
	return String(codec.parameters?.[PROFILE_KEY] ?? "").toLowerCase();
};

const swapProfile = <T extends CodecLike>(
	codec: T,
	from: string,
	to: string,
): T => {
	const profile = profileOf(codec);

	if (codec.mimeType.toLowerCase() !== H264 || !profile.startsWith(from)) {
		return codec;
	}

	return {
		...codec,
		parameters: {
			...codec.parameters,
			[PROFILE_KEY]: `${to}${profile.slice(from.length)}`,
		},
	};
};

const swapCodecs = <T extends { codecs?: CodecLike[] }>(
	value: T,
	from: string,
	to: string,
): T => {
	if (!value.codecs) return value;

	const codecs = value.codecs.map((codec) => swapProfile(codec, from, to));

	return codecs.some((codec, index) => codec !== value.codecs?.[index])
		? { ...value, codecs }
		: value;
};

export const browserSendCodecs = (): readonly NativeCodec[] => {
	if (typeof RTCRtpSender === "undefined") return [];

	return RTCRtpSender.getCapabilities?.("video")?.codecs ?? [];
};

export const sendsPlainBaseline = (
	handlerName: string | undefined,
	native: readonly NativeCodec[],
): boolean => {
	return (
		!!handlerName?.startsWith("Chrome") &&
		native.some(
			(codec) =>
				codec.mimeType.toLowerCase() === H264 &&
				new RegExp(`${PROFILE_KEY}=${BASELINE}`, "i").test(
					codec.sdpFmtpLine ?? "",
				),
		)
	);
};

export const profileSwapsFor = (
	router: types.RtpCapabilities,
): ProfileSwaps => {
	const offered = (router.codecs ?? [])
		.filter((codec) => codec.mimeType.toLowerCase() === H264)
		.map(profileOf);

	return ROUTER_TO_HARDWARE.filter(
		([constrained, plain]) =>
			offered.some((profile) => profile.startsWith(constrained)) &&
			!offered.some((profile) => profile.startsWith(plain)),
	);
};

export const withHardwareProfiles = (
	router: types.RtpCapabilities,
	swaps: ProfileSwaps,
): types.RtpCapabilities => {
	return swaps.reduce(
		(caps, [constrained, plain]) => swapCodecs(caps, constrained, plain),
		router,
	);
};

export const asRouterProfiles = <T extends { codecs?: CodecLike[] }>(
	value: T,
	swaps: ProfileSwaps,
): T => {
	return swaps.reduce(
		(swapped, [constrained, plain]) => swapCodecs(swapped, plain, constrained),
		value,
	);
};
