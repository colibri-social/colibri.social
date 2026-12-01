import type { ColibriErrorCode } from "@colibri-social/lib";
import { detectDevice, type types } from "mediasoup-client";

const WEBKIT_MIN_MAJOR = 605;
const OTHER_ENGINE = /\b(?:Chrome|Chromium|Edg|OPR|Firefox)\b/i;

export const webKitFallbackHandler = (
	userAgent: string | undefined,
): types.BuiltinHandlerName | undefined => {
	if (!userAgent || OTHER_ENGINE.test(userAgent)) return undefined;

	const major = Number(userAgent.match(/AppleWebKit\/(\d+)/i)?.[1]);

	if (!Number.isFinite(major) || major < WEBKIT_MIN_MAJOR) return undefined;

	return "Safari12";
};

const currentUserAgent = (): string | undefined => {
	return typeof navigator === "undefined" ? undefined : navigator.userAgent;
};

const currentUserAgentData = (): types.NavigatorUAData | undefined => {
	return typeof navigator === "undefined"
		? undefined
		: (navigator as Navigator & { userAgentData?: types.NavigatorUAData })
				.userAgentData;
};

export const supportsWebRtc = (): boolean => {
	return typeof RTCPeerConnection !== "undefined";
};

const DEVICE_OUTCOME_CODES = new Set<ColibriErrorCode>([
	"DevicePermissionDenied",
	"DeviceUnavailable",
]);

export const isDeviceOutcome = (code: ColibriErrorCode): boolean => {
	return DEVICE_OUTCOME_CODES.has(code);
};

export const pickVoiceHandler = (
	userAgent: string | undefined = currentUserAgent(),
	userAgentData: types.NavigatorUAData | undefined = currentUserAgentData(),
): types.BuiltinHandlerName | undefined => {
	return (
		detectDevice(userAgent, userAgentData) ?? webKitFallbackHandler(userAgent)
	);
};
