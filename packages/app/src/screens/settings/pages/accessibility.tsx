import { AccessibilitySettings } from "@colibri-social/ui";
import { hapticsSetting } from "../../../data/haptics-setting";
import { useData } from "../../../data/store";
import { hapticsAvailable } from "../../../native/haptics-system";
import type { Platform } from "../../../screen/platform";

export default function AccessibilityPage(props: { platform: Platform }) {
	const data = useData();
	const [haptics, setHaptics] = hapticsSetting();

	const client = () => {
		return data.preferences.client();
	};

	return (
		<AccessibilitySettings
			platform={props.platform}
			reduceMotion={client().reduceMotion}
			onReduceMotionChange={(choice) =>
				void data.preferences.setClient({
					reduceMotion: choice === "system" ? undefined : choice,
				})
			}
			autoplayAnimatedImages={client().autoplayGifs}
			animatedImageLoopLimit={client().gifLoopLimit}
			onAnimatedImagesChange={(change) =>
				void data.preferences.setClient(
					change.autoplay
						? { autoplayGifs: undefined, gifLoopLimit: change.loopLimit }
						: { autoplayGifs: false },
				)
			}
			haptics={
				hapticsAvailable()
					? {
							enabled: haptics(),
							onChange: setHaptics,
						}
					: undefined
			}
		/>
	);
}
