import { currentReleasePlatform } from "../data/release-notes";
import type { VoiceController } from "../data/voice";

type CameraVoice = Pick<
	VoiceController,
	"current" | "camera" | "cameraPending" | "toggleCamera"
>;

type VisibilityTarget = Pick<
	Document,
	"visibilityState" | "addEventListener" | "removeEventListener"
>;

type BackgroundCameraOptions = {
	ios?: boolean;
	target?: VisibilityTarget;
};

const defaultTarget = (): VisibilityTarget | undefined => {
	return typeof document === "undefined" ? undefined : document;
};

export const installBackgroundCamera = (
	voice: CameraVoice,
	options: BackgroundCameraOptions = {},
): (() => void) => {
	const ios = options.ios ?? currentReleasePlatform() === "ios";
	const target = options.target ?? defaultTarget();

	if (!ios || !target) return () => {};

	const onChange = () => {
		if (target.visibilityState !== "hidden") return;
		if (!voice.current() || !voice.camera() || voice.cameraPending()) return;

		voice.toggleCamera();
	};

	target.addEventListener("visibilitychange", onChange);

	return () => target.removeEventListener("visibilitychange", onChange);
};
