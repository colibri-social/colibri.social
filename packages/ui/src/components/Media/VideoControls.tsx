import { createSignal, Show } from "solid-js";
import {
	AnimatedPlayPauseIcon,
	AnimatedVolumeIcon,
	type VolumeLevel,
} from "../../icons/animated/media";
import {
	AnimatedMaximizeIcon,
	AnimatedMinimizeIcon,
} from "../../icons/animated/navigation";
import { cx } from "../../utils/cx";
import { keyboardFocusWithin } from "../../utils/keyboard-modality";
import { formatClock } from "./format";
import { Scrubber } from "./Scrubber";

export type VideoControlsProps = {
	label: string;
	visible: boolean;
	playing: boolean;
	muted: boolean;
	volume: number;
	volumeLevel: VolumeLevel;
	fullscreen: boolean;
	time: number;
	duration: number;
	buffered: [number, number][];
	onToggle: () => void;
	onToggleMute: () => void;
	onToggleFullscreen: () => void;
	onVolume: (next: number) => void;
	onSeekStart: () => void;
	onSeek: (next: number) => void;
	onSeekEnd: (next: number) => void;
};

export const COMPACT_WIDTH = 200;

const fadeClass =
	"transition-opacity duration-[calc(160ms*var(--motion-scale))] ease-out motion-reduce:transition-none reduced-motion:transition-none";

const controlButton =
	"pressable flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control-sm border-0 bg-transparent p-0 text-white outline-none hover:bg-white/15 focus-ring [&_svg]:size-5";

const matches = (query: string) => {
	return typeof window !== "undefined" && !!window.matchMedia?.(query).matches;
};

export const VideoControls = (props: VideoControlsProps) => {
	const volumeFocus = keyboardFocusWithin();
	const [volumeHover, setVolumeHover] = createSignal(false);

	const [fineHover] = createSignal(
		matches("(hover: hover) and (pointer: fine)"),
	);

	return (
		<div
			data-video-controls=""
			inert={!props.visible}
			class={cx(
				"@container pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-linear-to-t from-black/75 via-black/40 to-transparent px-2 pt-8 pb-1.5",
				props.fullscreen && "px-safe-offset-3 pb-safe-offset-2",
				fadeClass,
				props.visible ? "opacity-100" : "opacity-0",
			)}
		>
			<Scrubber
				tone="overlay"
				label={`Seek ${props.label}`}
				value={props.time}
				max={props.duration}
				buffered={props.buffered}
				class={cx("mx-1", props.visible && "pointer-events-auto")}
				onSeekStart={props.onSeekStart}
				onSeek={props.onSeek}
				onSeekEnd={props.onSeekEnd}
			/>
			<div
				class={cx(
					"flex items-center gap-1",
					props.visible &&
						"[&>[data-video-volume-group]]:pointer-events-auto [&>button]:pointer-events-auto",
				)}
			>
				<button
					type="button"
					data-icon-host=""
					aria-pressed={props.playing}
					aria-label={props.playing ? "Pause" : "Play"}
					class={cx(controlButton, "@max-[200px]:hidden")}
					onClick={() => props.onToggle()}
				>
					<AnimatedPlayPauseIcon playing={props.playing} />
				</button>
				<span class="px-1 text-xs font-semibold whitespace-nowrap text-white/90 tabular-nums">
					{formatClock(props.time)}
					<span data-video-duration="" class="@max-[240px]:hidden">
						{" / "}
						{formatClock(props.duration)}
					</span>
				</span>
				<span class="flex-1" />
				<div
					data-video-volume-group=""
					class="group/volume flex min-w-0 items-center @max-[200px]:hidden"
					data-hover={volumeHover() ? "" : undefined}
					onPointerEnter={(event) => {
						if (event.pointerType === "mouse") setVolumeHover(true);
					}}
					onPointerLeave={() => setVolumeHover(false)}
					onFocusIn={volumeFocus.onFocusIn}
					onFocusOut={volumeFocus.onFocusOut}
					onPointerDown={volumeFocus.onPointerDown}
				>
					<Show when={fineHover()}>
						<div
							data-video-volume=""
							class={cx(
								"ring-room-y w-0 min-w-0 shrink overflow-hidden opacity-0 transition-[width,opacity] duration-[calc(160ms*var(--motion-scale))] ease-out motion-reduce:transition-none reduced-motion:transition-none",
								"group-data-keyboard-focus/volume:w-16 group-data-keyboard-focus/volume:opacity-100 group-data-hover/volume:w-16 group-data-hover/volume:opacity-100",
							)}
						>
							<Scrubber
								tone="overlay"
								label="Volume"
								value={props.muted ? 0 : props.volume}
								max={1}
								step={0.1}
								formatTime={(value) => `${Math.round(value * 100)}%`}
								valueText={(value) => `${Math.round(value * 100)}%`}
								class="mx-1.5"
								onSeek={props.onVolume}
							/>
						</div>
					</Show>
					<button
						type="button"
						data-icon-host=""
						aria-pressed={props.muted}
						aria-label={props.muted ? "Unmute" : "Mute"}
						class={controlButton}
						onClick={() => props.onToggleMute()}
					>
						<AnimatedVolumeIcon level={props.volumeLevel} />
					</button>
				</div>
				<button
					type="button"
					data-icon-host=""
					aria-label={props.fullscreen ? "Exit fullscreen" : "Fullscreen"}
					class={controlButton}
					onClick={() => props.onToggleFullscreen()}
				>
					<Show when={props.fullscreen} fallback={<AnimatedMaximizeIcon />}>
						<AnimatedMinimizeIcon />
					</Show>
				</button>
			</div>
		</div>
	);
};
