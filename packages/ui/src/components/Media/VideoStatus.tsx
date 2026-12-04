import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { PlayIcon } from "@solar-icons/solid/bold/play";
import { Show } from "solid-js";
import { Spinner } from "../Spinner/Spinner";

export type VideoStatusProps = {
	playing: boolean;
	waiting: boolean;
	failed: boolean;
	blocked: boolean;
	onRetry: () => void;
};

export const VideoStatus = (props: VideoStatusProps) => {
	return (
		<>
			<Show when={!props.playing && !props.failed && !props.waiting}>
				<span
					aria-hidden="true"
					data-video-badge=""
					class="pointer-events-none absolute inset-0 z-[1] flex items-center justify-center"
				>
					<span class="pointer-events-auto flex size-12 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white [&>svg]:size-6">
						<PlayIcon />
					</span>
				</span>
			</Show>
			<Show when={props.waiting && !props.failed}>
				<span
					data-video-buffering=""
					class="pointer-events-none absolute inset-0 flex items-center justify-center"
				>
					<span class="flex size-12 items-center justify-center rounded-full bg-black/65">
						<Spinner size={24} label="Loading video" />
					</span>
				</span>
			</Show>
			<Show when={props.failed}>
				<div
					role="alert"
					data-video-error=""
					class="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 p-4 text-center"
				>
					<span class="text-white/70 [&>svg]:size-6">
						<DangerTriangleIcon />
					</span>
					<span class="text-sm font-semibold">This video can't be played</span>
					<Show when={!props.blocked}>
						<button
							type="button"
							class="cursor-pointer rounded-control-xs border-0 bg-transparent px-1 py-0.5 text-sm font-semibold text-white/80 underline-offset-2 outline-none hover:text-white hover:underline focus-ring"
							onClick={() => props.onRetry()}
						>
							Try again
						</button>
					</Show>
				</div>
			</Show>
		</>
	);
};
