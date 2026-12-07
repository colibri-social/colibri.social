import { For, Show } from "solid-js";
import { cx } from "../../utils/cx";
import {
	ListGroup,
	RadioRow,
	RadioRowGroup,
	SectionLabel,
	ToggleRow,
} from "../List/List";
import {
	Select,
	type SelectOption,
	type SelectPlatform,
} from "../Select/Select";
import type { ReduceMotionPreference } from "./types";

export const GIF_LOOP_LIMITS = [1, 2, 3, 5] as const;

const UNLIMITED_LOOPS = "unlimited";

const PLAY_ON_DEMAND = "demand";

export const ACCESSIBILITY_SETTINGS_COPY = {
	motion: "Motion",
	motionSystem: "Match my device",
	motionSystemDescription: "Follows the reduce motion setting on your device.",
	motionOn: "Reduce motion",
	motionOnDescription:
		"Turns off animations and pauses animated images until you hover over them.",
	motionOff: "Show all motion",
	motionOffDescription:
		"Keeps animations on, even when your device asks for less motion.",
	animatedImages: "Animated images",
	animatedImagesPlay: "Play animated images",
	animatedImagesDescription:
		"Covers GIFs, custom emoji, profile pictures, banners and role badges. A paused image plays again when you hover over it or open it.",
	loopsUnlimited: "Keep playing",
	loopsOnDemand: "Don't play automatically",
	feedback: "Feedback",
	haptics: "Haptics",
	hapticsDescription:
		"Vibrate on taps, drags and alerts. Follows your device's touch feedback setting.",
} as const;

const MOTION_CHOICES: {
	value: ReduceMotionPreference;
	title: string;
	description: string;
}[] = [
	{
		value: "system",
		title: ACCESSIBILITY_SETTINGS_COPY.motionSystem,
		description: ACCESSIBILITY_SETTINGS_COPY.motionSystemDescription,
	},
	{
		value: "on",
		title: ACCESSIBILITY_SETTINGS_COPY.motionOn,
		description: ACCESSIBILITY_SETTINGS_COPY.motionOnDescription,
	},
	{
		value: "off",
		title: ACCESSIBILITY_SETTINGS_COPY.motionOff,
		description: ACCESSIBILITY_SETTINGS_COPY.motionOffDescription,
	},
];

const isReduceMotion = (value: string): value is ReduceMotionPreference => {
	return MOTION_CHOICES.some((choice) => choice.value === value);
};

const loopLabel = (limit: number) => {
	return limit === 1 ? "Play once" : `Play ${limit} times`;
};

const loopOptions = (): SelectOption[] => {
	return [
		...GIF_LOOP_LIMITS.map((limit) => ({
			value: String(limit),
			label: loopLabel(limit),
		})),
		{
			value: UNLIMITED_LOOPS,
			label: ACCESSIBILITY_SETTINGS_COPY.loopsUnlimited,
		},
		{
			value: PLAY_ON_DEMAND,
			label: ACCESSIBILITY_SETTINGS_COPY.loopsOnDemand,
		},
	];
};

const loopValue = (limit: number | undefined, autoplay: boolean) => {
	if (!autoplay) return PLAY_ON_DEMAND;

	return limit && (GIF_LOOP_LIMITS as readonly number[]).includes(limit)
		? String(limit)
		: UNLIMITED_LOOPS;
};

export type AccessibilitySettingsProps = {
	reduceMotion: ReduceMotionPreference;
	onReduceMotionChange: (choice: ReduceMotionPreference) => void;
	autoplayAnimatedImages: boolean;
	animatedImageLoopLimit?: number;
	onAnimatedImagesChange: (change: {
		autoplay: boolean;
		loopLimit?: number;
	}) => void;
	haptics?: {
		enabled: boolean;
		onChange: (enabled: boolean) => void;
	};
	platform?: SelectPlatform;
	class?: string;
};

export const AccessibilitySettings = (props: AccessibilitySettingsProps) => {
	return (
		<div
			data-accessibility-settings=""
			class={cx("flex w-full min-w-0 flex-col gap-6", props.class)}
		>
			<RadioRowGroup
				label={ACCESSIBILITY_SETTINGS_COPY.motion}
				value={props.reduceMotion}
				onChange={(value) => {
					if (isReduceMotion(value)) props.onReduceMotionChange(value);
				}}
			>
				<For each={MOTION_CHOICES}>
					{(choice) => (
						<RadioRow
							value={choice.value}
							title={choice.title}
							description={choice.description}
							keywords={["motion", "animation", "reduce motion"]}
						/>
					)}
				</For>
			</RadioRowGroup>
			<section data-animated-image-settings="" class="flex flex-col gap-2">
				<SectionLabel label={ACCESSIBILITY_SETTINGS_COPY.animatedImages} />
				<Select
					platform={props.platform}
					options={loopOptions()}
					value={loopValue(
						props.animatedImageLoopLimit,
						props.autoplayAnimatedImages,
					)}
					onChange={(value) => {
						if (value === PLAY_ON_DEMAND) {
							props.onAnimatedImagesChange({ autoplay: false });

							return;
						}

						const limit = Number(value);

						props.onAnimatedImagesChange({
							autoplay: true,
							loopLimit: Number.isInteger(limit) ? limit : undefined,
						});
					}}
					label={ACCESSIBILITY_SETTINGS_COPY.animatedImagesPlay}
					description={ACCESSIBILITY_SETTINGS_COPY.animatedImagesDescription}
				/>
			</section>
			<Show when={props.haptics}>
				{(haptics) => (
					<ListGroup label={ACCESSIBILITY_SETTINGS_COPY.feedback}>
						<ToggleRow
							title={ACCESSIBILITY_SETTINGS_COPY.haptics}
							description={ACCESSIBILITY_SETTINGS_COPY.hapticsDescription}
							keywords={["haptics", "vibration", "touch feedback"]}
							checked={haptics().enabled}
							onChange={(enabled) => haptics().onChange(enabled)}
						/>
					</ListGroup>
				)}
			</Show>
		</div>
	);
};
