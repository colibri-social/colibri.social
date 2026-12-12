import { createRoot } from "solid-js";
import { DEVICE_KEYS, devicePref } from "./device-prefs";
import { SCREEN_CODEC_CANDIDATES } from "./voice/video-codec";

export const AUTOMATIC_SCREEN_CODEC = "auto";

const isScreenCodecOverride = (value: unknown): value is string => {
	return (
		value === AUTOMATIC_SCREEN_CODEC ||
		(typeof value === "string" && SCREEN_CODEC_CANDIDATES.includes(value))
	);
};

let shared: ReturnType<typeof devicePref<string>> | undefined;

export const screenCodecOverride = () => {
	shared ??= createRoot(() =>
		devicePref(
			DEVICE_KEYS.screenCodec,
			AUTOMATIC_SCREEN_CODEC,
			isScreenCodecOverride,
		),
	);

	return shared;
};

export const effectiveScreenCodec = (
	developerMode: boolean,
): string | undefined => {
	const [value] = screenCodecOverride();
	const codec = value();

	return developerMode && codec !== AUTOMATIC_SCREEN_CODEC ? codec : undefined;
};
