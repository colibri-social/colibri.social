import { GamepadIcon } from "@solar-icons/solid/bold/gamepad";
import { MusicNoteIcon } from "@solar-icons/solid/bold/music-note";
import { PlayIcon } from "@solar-icons/solid/bold/play";
import { StreamIcon } from "@solar-icons/solid/bold/stream";
import type { Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import { cx } from "../../utils/cx";

const KIND_ICONS: Record<string, Component> = {
	listening: MusicNoteIcon,
	playing: GamepadIcon,
	streaming: StreamIcon,
	watching: PlayIcon,
};

export type ActivityIconProps = {
	kind?: string;
	class?: string;
};

export const ActivityIcon = (props: ActivityIconProps) => {
	return (
		<span
			aria-hidden="true"
			data-activity-icon={props.kind ?? "listening"}
			class={cx(
				"flex shrink-0 items-center justify-center [&>svg]:size-full",
				props.class,
			)}
		>
			<Dynamic
				component={KIND_ICONS[props.kind ?? "listening"] ?? MusicNoteIcon}
			/>
		</span>
	);
};
