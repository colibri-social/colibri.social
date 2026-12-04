import {
	createEffect,
	createSignal,
	type JSX,
	on,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { cx } from "../../utils/cx";
import { motionScale } from "../../utils/motion";
import { claimPlayback, releasePlayback } from "./handoff";
import { Video } from "./Video";
import { COMPACT_WIDTH, VideoControls } from "./VideoControls";
import { VideoSource } from "./VideoSource";
import { VideoStatus } from "./VideoStatus";
import { createVideoPlayback } from "./video-playback";

export type VideoPlayerHandle = {
	currentTime: () => number;
	playing: () => boolean;
	play: () => Promise<void>;
	pause: () => void;
	seek: (time: number) => void;
	element: () => HTMLVideoElement | undefined;
};

export type VideoPlayerHandoff = "inline" | "viewer";

export type VideoPlayerProps = {
	src: string;
	mimeType?: string;
	poster?: string;
	width?: number;
	height?: number;
	label?: string;
	autoPlay?: boolean;
	muted?: boolean;
	startTime?: number;
	fit?: "contain" | "cover";
	interactive?: boolean;
	controlsHideDelay?: number;
	handoff?: VideoPlayerHandoff;
	onTimeUpdate?: (time: number) => void;
	onPlayingChange?: (playing: boolean) => void;
	onStartedChange?: (started: boolean) => void;
	onReady?: (video: HTMLVideoElement) => void;
	onError?: () => void;
	ref?: (handle: VideoPlayerHandle) => void;
	class?: string;
	style?: JSX.CSSProperties;
};

const HIDE_DELAY_MS = 2500;
const SEEK_STEP = 5;
const JUMP_STEP = 10;
const TAP_EXEMPT = "button, a, [role='slider'], [data-video-volume]";

export const VideoPlayer = (props: VideoPlayerProps) => {
	const [controls, setControls] = createSignal(true);
	const [scrubbing, setScrubbing] = createSignal(false);
	const [fullscreen, setFullscreen] = createSignal(false);

	const playback = createVideoPlayback(props, scrubbing);

	let root: HTMLElement | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;
	let resumeAfterScrub = false;

	const interactive = () => {
		return props.interactive !== false;
	};

	const label = () => {
		return props.label ?? "Video";
	};

	const clearHide = () => {
		return clearTimeout(hideTimer);
	};

	const scheduleHide = () => {
		clearHide();

		if (!playback.playing() || scrubbing()) return;

		hideTimer = setTimeout(
			() => {
				if (!playback.playing() || scrubbing()) return;
				if (root?.querySelector("[data-video-controls]:focus-within")) return;

				setControls(false);
			},
			(props.controlsHideDelay ?? HIDE_DELAY_MS) * motionScale(),
		);
	};

	const reveal = () => {
		setControls(true);
		scheduleHide();
	};

	const toggleFullscreen = async () => {
		const video = playback.element();

		if (!root || !video) return;

		if (document.fullscreenElement) {
			await document.exitFullscreen().catch(() => {});

			return;
		}

		if (root.requestFullscreen) {
			await root.requestFullscreen().catch(() => {
				video.webkitEnterFullscreen?.();
			});

			return;
		}

		video.webkitEnterFullscreen?.();
	};

	const handle: VideoPlayerHandle = {
		currentTime: () => playback.element()?.currentTime ?? playback.time(),
		playing: playback.playing,
		play: playback.play,
		pause: playback.pause,
		seek: playback.seek,
		element: playback.element,
	};

	createEffect(
		on(playback.playing, (isPlaying) => {
			props.onPlayingChange?.(isPlaying);

			if (isPlaying) scheduleHide();
			else {
				clearHide();
				setControls(true);
			}
		}),
	);

	createEffect(
		on(playback.started, (value) => props.onStartedChange?.(value), {
			defer: true,
		}),
	);

	const onFullscreenChange = () => {
		return setFullscreen(document.fullscreenElement === root);
	};

	const onTap = (event: MouseEvent) => {
		if (!interactive() || playback.failed()) return;
		if ((event.target as Element).closest(TAP_EXEMPT)) return;

		const touch =
			(event as PointerEvent).pointerType === "touch" ||
			(event as PointerEvent).pointerType === "pen";

		const compact = (root?.clientWidth ?? Infinity) <= COMPACT_WIDTH;

		if (touch && playback.playing() && !controls() && !compact) {
			reveal();

			return;
		}

		playback.toggle();
		reveal();
	};

	const onKeyDown: JSX.EventHandler<HTMLElement, KeyboardEvent> = (event) => {
		const video = playback.element();

		if (!interactive() || !video) return;

		const target = event.target as Element;

		const onControl =
			target !== root && !!target.closest("button, a, [role='slider']");

		const key = event.key.toLowerCase();
		const now = video.currentTime;

		const actions: Record<string, () => void> = {
			k: playback.toggle,
			j: () => playback.seek(now - JUMP_STEP),
			l: () => playback.seek(now + JUMP_STEP),
			arrowleft: () => playback.seek(now - SEEK_STEP),
			arrowright: () => playback.seek(now + SEEK_STEP),
			m: playback.toggleMute,
			f: () => void toggleFullscreen(),
		};

		if (key === " " && !onControl) actions[" "] = playback.toggle;

		const action = actions[key];

		if (!action) return;
		if (onControl && (key === "arrowleft" || key === "arrowright")) return;

		event.preventDefault();
		event.stopPropagation();
		action();
		reveal();
	};

	onMount(() => {
		const video = playback.element();

		props.ref?.(handle);
		root?.addEventListener("click", onTap);
		document.addEventListener("fullscreenchange", onFullscreenChange);

		if (props.handoff === "viewer") claimPlayback(playback.handoffKey());
		if (video && video.readyState >= 1) playback.onLoadedMetadata();

		onCleanup(() => {
			const current = playback.element();

			root?.removeEventListener("click", onTap);
			document.removeEventListener("fullscreenchange", onFullscreenChange);
			clearHide();

			if (props.handoff === "viewer" && current) {
				releasePlayback(playback.handoffKey(), {
					time: current.currentTime,
					playing: !current.paused && !current.ended,
				});
			}

			current?.pause();
		});
	});

	const aspect = () => {
		return props.width && props.height
			? `${props.width} / ${props.height}`
			: undefined;
	};

	const showControls = () => {
		return interactive() && (controls() || !playback.playing());
	};

	return (
		<section
			ref={root}
			aria-label={`Video player: ${label()}`}
			tabindex={interactive() ? 0 : -1}
			data-video-player=""
			data-playing={playback.playing() || undefined}
			data-started={playback.started() || undefined}
			data-controls={showControls() ? "visible" : "hidden"}
			data-fullscreen={fullscreen() || undefined}
			class={cx(
				"group/video relative isolate overflow-hidden bg-black text-white outline-none",
				"focus-ring-inset",
				playback.playing() && !showControls() && "cursor-none",
				props.class,
			)}
			style={{ "aspect-ratio": aspect(), ...props.style }}
			onKeyDown={onKeyDown}
			onPointerMove={(event) => {
				if (event.pointerType === "mouse" && interactive()) reveal();
			}}
			onFocusIn={() => interactive() && reveal()}
		>
			<div
				data-video-surface=""
				class={cx("absolute inset-0", interactive() && "cursor-pointer")}
			>
				<Video
					ref={playback.bindVideo}
					poster={props.poster}
					muted={props.muted}
					playsinline
					preload="metadata"
					aria-label={label()}
					class={cx(
						"block size-full",
						props.fit === "cover" ? "object-cover" : "object-contain",
					)}
					{...playback.events}
				>
					<VideoSource
						src={props.src}
						mimeType={props.mimeType}
						onError={playback.fail}
						onBlocked={playback.block}
					/>
				</Video>
			</div>
			<VideoStatus
				playing={playback.playing()}
				waiting={playback.waiting()}
				failed={playback.failed()}
				blocked={playback.blocked()}
				onRetry={playback.retry}
			/>
			<Show when={interactive() && !playback.failed()}>
				<VideoControls
					label={label()}
					visible={showControls()}
					fullscreen={fullscreen()}
					playing={playback.playing()}
					time={playback.time()}
					duration={playback.duration()}
					buffered={playback.buffered()}
					muted={playback.muted()}
					volume={playback.volume()}
					volumeLevel={playback.volumeLevel()}
					onSeekStart={() => {
						setScrubbing(true);
						clearHide();
						resumeAfterScrub = playback.playing();

						if (resumeAfterScrub) playback.element()?.pause();
					}}
					onSeek={playback.preview}
					onSeekEnd={(next) => {
						playback.seek(next);
						setScrubbing(false);

						if (resumeAfterScrub) void playback.play();

						resumeAfterScrub = false;
						scheduleHide();
					}}
					onToggle={playback.toggle}
					onVolume={playback.setLevel}
					onToggleMute={playback.toggleMute}
					onToggleFullscreen={() => void toggleFullscreen()}
				/>
			</Show>
		</section>
	);
};
