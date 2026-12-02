import { currentReleasePlatform } from "../data/release-notes";

export type AndroidHapticsBridge = {
	perform: (kind: string) => void;
};

export const androidHapticsBridge = () => {
	return typeof window === "undefined"
		? undefined
		: (window as unknown as { __colibriHaptics?: AndroidHapticsBridge })
				.__colibriHaptics;
};

export const hapticsAvailable = (
	platform: string = currentReleasePlatform(),
) => {
	return platform === "ios" || platform === "android";
};
