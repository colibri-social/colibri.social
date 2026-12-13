import type {
	ScreenShareFramerate,
	ScreenShareResolution,
} from "@colibri-social/ui";
import { isChromium } from "./browser";

export type ScreenShareQuality = {
	resolution: ScreenShareResolution;
	framerate: ScreenShareFramerate;
};

export type ScreenShareOptions = ScreenShareQuality & {
	shareAudio: boolean;
};

export type DisplayMediaRequest = {
	video: MediaTrackConstraints;
	audio: false | MediaTrackConstraints;
	systemAudio?: "include" | "exclude";
	restrictOwnAudio?: boolean;
	selfBrowserSurface?: "include" | "exclude";
	surfaceSwitching?: "include" | "exclude";
};

export type ScreenSize = {
	width: number;
	height: number;
};

export const DEFAULT_SCREEN_SHARE: ScreenShareOptions = {
	resolution: "1080",
	framerate: 30,
	shareAudio: false,
};

export const SCREEN_SHARE_RESOLUTIONS: readonly ScreenShareResolution[] = [
	"720",
	"1080",
	"1440",
	"source",
];

export const SCREEN_SHARE_FRAMERATES: readonly ScreenShareFramerate[] = [
	15, 30, 60,
];

export const DISPLAY_MEDIA_FRAMERATE: ScreenShareFramerate = 60;

const DETAIL_FRAMERATE_CEILING = 30;

const DISPLAY_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
	echoCancellation: false,
	noiseSuppression: false,
	autoGainControl: false,
	channelCount: 2,
};

const RESOLUTION_BOXES: Record<ScreenShareResolution, ScreenSize | undefined> =
	{
		"720": { width: 1280, height: 720 },
		"1080": { width: 1920, height: 1080 },
		"1440": { width: 2560, height: 1440 },
		source: undefined,
	};

const ASPECT_TOLERANCE = 0.02;

const MAX_BITRATES: Record<
	ScreenShareResolution,
	Record<ScreenShareFramerate, number>
> = {
	"720": { 15: 1_500_000, 30: 2_500_000, 60: 4_000_000 },
	"1080": { 15: 2_500_000, 30: 4_500_000, 60: 8_000_000 },
	"1440": { 15: 4_000_000, 30: 8_000_000, 60: 17_000_000 },
	source: { 15: 4_000_000, 30: 8_000_000, 60: 17_000_000 },
};

export const fitScreenSize = (
	resolution: ScreenShareResolution,
	source: ScreenSize,
): ScreenSize => {
	const box = RESOLUTION_BOXES[resolution];
	const portrait = source.height > source.width;
	const boxWidth = box && (portrait ? box.height : box.width);
	const boxHeight = box && (portrait ? box.width : box.height);

	const scale =
		boxWidth === undefined || boxHeight === undefined
			? 1
			: Math.min(1, boxWidth / source.width, boxHeight / source.height);

	const even = (value: number) => {
		return Math.max(2, Math.round(value * scale) & ~1);
	};

	return { width: even(source.width), height: even(source.height) };
};

const positive = (value: unknown): number | undefined => {
	return typeof value === "number" && value > 0 ? value : undefined;
};

const sameShape = (a: ScreenSize, b: ScreenSize): boolean => {
	const ratio = a.width / a.height / (b.width / b.height);

	return Math.abs(ratio - 1) <= ASPECT_TOLERANCE;
};

export const screenSourceSize = (
	track: MediaStreamTrack,
): ScreenSize | undefined => {
	const capabilities = track.getCapabilities?.() ?? {};
	const settings = track.getSettings?.() ?? {};
	const surfaceWidth = positive(capabilities.width?.max);
	const surfaceHeight = positive(capabilities.height?.max);
	const frameWidth = positive(settings.width);
	const frameHeight = positive(settings.height);

	const surface =
		surfaceWidth !== undefined && surfaceHeight !== undefined
			? { width: surfaceWidth, height: surfaceHeight }
			: undefined;

	const frame =
		frameWidth !== undefined && frameHeight !== undefined
			? { width: frameWidth, height: frameHeight }
			: undefined;

	if (!surface || !frame) return surface ?? frame;

	return sameShape(surface, frame) ? surface : frame;
};

export const isScreenShareOptions = (
	value: unknown,
): value is ScreenShareOptions => {
	if (typeof value !== "object" || value === null) return false;

	const options = value as Record<string, unknown>;

	return (
		SCREEN_SHARE_RESOLUTIONS.includes(
			options.resolution as ScreenShareResolution,
		) &&
		SCREEN_SHARE_FRAMERATES.includes(
			options.framerate as ScreenShareFramerate,
		) &&
		typeof options.shareAudio === "boolean"
	);
};

const CODEC_BITRATE_FACTORS: Record<string, number> = {
	"video/vp9": 0.8,
	"video/av1": 0.65,
};

export const screenMaxBitrate = (
	quality: ScreenShareQuality,
	mimeType?: string,
): number => {
	const factor = CODEC_BITRATE_FACTORS[mimeType?.toLowerCase() ?? ""] ?? 1;

	return Math.round(
		MAX_BITRATES[quality.resolution][quality.framerate] * factor,
	);
};

const INTERMEDIATE_BITRATE_FACTOR = 4;

const MIN_INTERMEDIATE_BITRATE = 20_000_000;

const MAX_INTERMEDIATE_BITRATE = 50_000_000;

export const screenIntermediateBitrate = (
	quality: ScreenShareQuality,
): number => {
	return Math.min(
		MAX_INTERMEDIATE_BITRATE,
		Math.max(
			MIN_INTERMEDIATE_BITRATE,
			screenMaxBitrate(quality) * INTERMEDIATE_BITRATE_FACTOR,
		),
	);
};

export const screenContentHint = (quality: ScreenShareQuality): string => {
	return quality.framerate <= DETAIL_FRAMERATE_CEILING ? "detail" : "motion";
};

export const SCREEN_DEGRADATION_PREFERENCE: RTCDegradationPreference =
	"maintain-resolution";

export const screenVideoConstraints = (
	quality: ScreenShareQuality,
	source?: ScreenSize,
): MediaTrackConstraints => {
	const constraints: MediaTrackConstraints = {
		frameRate: { ideal: quality.framerate, max: quality.framerate },
	};

	if (!source || RESOLUTION_BOXES[quality.resolution] === undefined) {
		return constraints;
	}

	const { width, height } = fitScreenSize(quality.resolution, source);

	constraints.width = { ideal: width, max: width };
	constraints.height = { ideal: height, max: height };

	return constraints;
};

const SCREEN_LOW_LAYER_BITRATE_SHARE = 0.15;

export const screenEncodings = (
	quality: ScreenShareQuality,
	scalabilityMode?: string,
	simulcast = true,
	mimeType?: string,
): RTCRtpEncodingParameters[] => {
	const maxBitrate = screenMaxBitrate(quality, mimeType);
	const layers = scalabilityMode ? { scalabilityMode } : {};

	const full: RTCRtpEncodingParameters = {
		maxBitrate,
		maxFramerate: quality.framerate,
		...layers,
	};

	if (!simulcast) return [full];

	return [
		{
			scaleResolutionDownBy: 2,
			maxBitrate: Math.round(maxBitrate * SCREEN_LOW_LAYER_BITRATE_SHARE),
			maxFramerate: quality.framerate,
			...layers,
		},
		{ ...full, scaleResolutionDownBy: 1 },
	];
};

export const screenEncodingTarget = (
	quality: ScreenShareQuality,
	settings: { width?: number; height?: number } = {},
): { width: number; height: number; framerate: number; bitrate: number } => {
	const height =
		settings.height ?? RESOLUTION_BOXES[quality.resolution]?.height ?? 1080;

	const width = settings.width ?? Math.round((height * 16) / 9);

	return {
		width,
		height,
		framerate: quality.framerate,
		bitrate: screenMaxBitrate(quality),
	};
};

export const screenCodecOptions = (
	quality: ScreenShareQuality,
	mimeType?: string,
): { videoGoogleStartBitrate: number } => {
	return {
		videoGoogleStartBitrate: Math.round(
			screenMaxBitrate(quality, mimeType) / 2000,
		),
	};
};

const displayMediaConstraints = (
	quality: ScreenShareQuality,
): MediaTrackConstraints => {
	return screenVideoConstraints({
		...quality,
		framerate: DISPLAY_MEDIA_FRAMERATE,
	});
};

export const displayMediaRequest = (
	options: ScreenShareOptions,
): DisplayMediaRequest => {
	return {
		video: displayMediaConstraints(options),
		audio: options.shareAudio ? DISPLAY_AUDIO_CONSTRAINTS : false,
		systemAudio: options.shareAudio ? "include" : "exclude",
		restrictOwnAudio: options.shareAudio,
		selfBrowserSurface: "exclude",
		surfaceSwitching: "include",
	};
};

export const isLinuxApp = (
	userAgent: string | undefined,
	nativeShell: boolean,
): boolean => {
	return (
		nativeShell &&
		!!userAgent &&
		/\bLinux\b/.test(userAgent) &&
		!/Android/.test(userAgent)
	);
};

export const supportsDisplayMedia = (): boolean => {
	return (
		typeof navigator !== "undefined" &&
		typeof navigator.mediaDevices?.getDisplayMedia === "function"
	);
};

export const supportsDisplayAudio = (userAgent?: string): boolean => {
	return isChromium(userAgent, {});
};

export type DisplaySurfaceHint = "monitor" | "window";

export const displayVideoRequest = (
	quality: ScreenShareQuality,
	surface?: DisplaySurfaceHint,
): DisplayMediaRequest => {
	return {
		video: {
			...displayMediaConstraints(quality),
			...(surface ? { displaySurface: surface } : {}),
		},
		audio: false,
		systemAudio: "exclude",
		selfBrowserSurface: "exclude",
		surfaceSwitching: "exclude",
	};
};

export const captureSurfaceKind = (
	displaySurface: string | undefined,
	requested?: DisplaySurfaceHint,
): "display" | "window" => {
	if (displaySurface === "window") return "window";

	return (requested ?? displaySurface) === "monitor" ? "display" : "window";
};
