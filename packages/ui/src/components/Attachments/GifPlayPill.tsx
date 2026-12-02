import { PauseIcon } from "@solar-icons/solid/bold/pause";
import { PlayIcon } from "@solar-icons/solid/bold/play";
import { Show } from "solid-js";
import { cx } from "../../utils/cx";

export type GifPlayPillProps = {
	playing: boolean;
	gif: boolean;
	onToggle: () => void;
	class?: string;
};

export const GifPlayPill = (props: GifPlayPillProps) => {
	const label = () => {
		const action = props.playing ? "Pause" : "Play";

		return `${action} ${props.gif ? "GIF" : "animation"}`;
	};

	return (
		<button
			type="button"
			data-gif-toggle=""
			aria-pressed={props.playing}
			aria-label={label()}
			onClick={() => props.onToggle()}
			class={cx(
				"absolute bottom-1.5 left-1.5 flex h-7 cursor-pointer items-center gap-1 rounded-control-sm border-0 bg-black/60 px-2 text-xs font-semibold text-white backdrop-blur-sm outline-none select-none hover:bg-black/75 focus-ring [&>svg]:size-3.5",
				props.class,
			)}
		>
			{props.playing ? <PauseIcon /> : <PlayIcon />}
			<Show when={props.gif}>
				<span aria-hidden="true" class="@max-[8rem]/tile:hidden">
					GIF
				</span>
			</Show>
		</button>
	);
};
