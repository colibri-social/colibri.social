import { FullScreenIcon } from "@solar-icons/solid/bold/full-screen";
import { QuitFullScreenIcon } from "@solar-icons/solid/bold/quit-full-screen";
import { createSignal, onCleanup, onMount } from "solid-js";
import { cx } from "../../utils/cx";
import { VideoSurface } from "./shared";

export type VideoWindowProps = {
	stream?: MediaStream;
	label: string;
	fullscreen: boolean;
	onFullscreenChange: (fullscreen: boolean) => void;
	class?: string;
};

export const VIDEO_WINDOW_COPY = {
	enter: "Fullscreen",
	exit: "Exit fullscreen",
};

const CONTROL_IDLE_MS = 3000;

export const VideoWindow = (props: VideoWindowProps) => {
	const [controlShown, setControlShown] = createSignal(false);
	let idleTimer: ReturnType<typeof setTimeout> | undefined;
	let stage: HTMLElement | undefined;

	const hideControl = () => {
		clearTimeout(idleTimer);
		setControlShown(false);
	};

	const showControl = (event: PointerEvent) => {
		if (event.pointerType === "touch") return;

		clearTimeout(idleTimer);
		setControlShown(true);
		idleTimer = setTimeout(hideControl, CONTROL_IDLE_MS);
	};

	const toggle = () => {
		props.onFullscreenChange(!props.fullscreen);
	};

	onMount(() => {
		const doc = stage?.ownerDocument;

		if (!doc) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || !props.fullscreen) return;

			event.preventDefault();
			props.onFullscreenChange(false);
		};

		doc.addEventListener("keydown", onKeyDown);
		onCleanup(() => doc.removeEventListener("keydown", onKeyDown));
	});

	onCleanup(() => clearTimeout(idleTimer));

	return (
		<section
			ref={stage}
			aria-label={props.label}
			data-video-window=""
			data-fullscreen={props.fullscreen ? "" : undefined}
			class={cx(
				"relative size-full overflow-hidden bg-black",
				props.fullscreen && !controlShown() && "cursor-none",
				props.class,
			)}
			on:pointerenter={showControl}
			on:pointermove={showControl}
			on:pointerleave={hideControl}
			on:dblclick={toggle}
		>
			<VideoSurface stream={props.stream} fit="contain" />
			<button
				type="button"
				aria-label={
					props.fullscreen ? VIDEO_WINDOW_COPY.exit : VIDEO_WINDOW_COPY.enter
				}
				class={cx(
					"focus-ring absolute right-3 bottom-3 z-10 grid size-9 cursor-pointer place-items-center rounded-control-sm bg-black/75 text-white hover:bg-black",
					"transition-opacity motion-reduce:transition-none focus-visible:pointer-events-auto focus-visible:opacity-100",
					!controlShown() && "pointer-events-none opacity-0",
				)}
				on:dblclick={(event) => event.stopPropagation()}
				onClick={toggle}
			>
				{props.fullscreen ? (
					<QuitFullScreenIcon aria-hidden="true" class="size-5" />
				) : (
					<FullScreenIcon aria-hidden="true" class="size-5" />
				)}
			</button>
		</section>
	);
};
