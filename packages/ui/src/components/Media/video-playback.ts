import { createLogger } from "@colibri-social/lib";
import {
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
} from "solid-js";
import type { VolumeLevel } from "../../icons/animated/media";
import { onPlaybackHandoff } from "./handoff";
import { mediaSourceKey, sameMediaSource } from "./VideoSource";

export type FullscreenVideo = HTMLVideoElement & {
	webkitEnterFullscreen?: () => void;
	webkitDisplayingFullscreen?: boolean;
};

export type VideoPlaybackProps = {
	src: string;
	mimeType?: string;
	autoPlay?: boolean;
	muted?: boolean;
	startTime?: number;
	handoff?: "inline" | "viewer";
	onTimeUpdate?: (time: number) => void;
	onReady?: (video: HTMLVideoElement) => void;
	onError?: () => void;
};

const log = createLogger("media");

const bufferedRanges = (video: HTMLVideoElement): [number, number][] => {
	const ranges: [number, number][] = [];

	for (let index = 0; index < video.buffered.length; index += 1) {
		ranges.push([video.buffered.start(index), video.buffered.end(index)]);
	}

	return ranges;
};

export const createVideoPlayback = (
	props: VideoPlaybackProps,
	scrubbing: () => boolean,
) => {
	const [playing, setPlaying] = createSignal(false);
	const [started, setStarted] = createSignal(false);
	const [time, setTime] = createSignal(props.startTime ?? 0);
	const [duration, setDuration] = createSignal(0);
	const [buffered, setBuffered] = createSignal<[number, number][]>([]);
	const [waiting, setWaiting] = createSignal(false);
	const [failed, setFailed] = createSignal(false);
	const [blocked, setBlocked] = createSignal(false);
	const [muted, setMuted] = createSignal(!!props.muted);
	const [volume, setVolume] = createSignal(1);

	let video: FullscreenVideo | undefined;
	let fixingDuration = false;
	let pendingStart = props.startTime ?? 0;
	let pendingPlay = !!props.autoPlay;
	let playingKey: string | undefined;

	const handoffKey = createMemo(() => mediaSourceKey(props.src));

	const volumeLevel = (): VolumeLevel => {
		if (muted() || volume() === 0) return "off";

		return volume() < 0.5 ? "low" : "high";
	};

	const awaitingMetadata = () => {
		return (
			!video ||
			video.readyState === HTMLMediaElement.HAVE_NOTHING ||
			fixingDuration
		);
	};

	const cancelPendingPlay = () => {
		pendingPlay = false;
		setPlaying(false);
		setWaiting(false);
	};

	const play = async () => {
		if (!video) return;

		if (awaitingMetadata()) {
			pendingPlay = true;
			setPlaying(true);
			setWaiting(true);

			return;
		}

		try {
			await video.play();
		} catch {
			setPlaying(false);
			setWaiting(false);
		}
	};

	const pause = () => {
		if (pendingPlay) cancelPendingPlay();

		return video?.pause();
	};

	const toggle = () => {
		if (!video || failed()) return;

		if (pendingPlay) cancelPendingPlay();
		else if (video.paused || video.ended) void play();
		else pause();
	};

	const seek = (next: number) => {
		if (!video) return;

		const bounded = Math.min(Math.max(next, 0), duration() || next);

		video.currentTime = bounded;
		setTime(bounded);
	};

	const toggleMute = () => {
		if (!video) return;

		const next = !video.muted;

		video.muted = next;

		if (!next && video.volume === 0) video.volume = 1;
	};

	const setLevel = (next: number) => {
		if (!video) return;

		video.volume = next;
		video.muted = next === 0;
	};

	const preview = (next: number) => {
		setTime(next);

		if (video) video.currentTime = next;
	};

	const retry = () => {
		setFailed(false);
		video?.load();
	};

	let shownSrc = props.src;

	createEffect(
		on(
			() => props.src,
			(src) => {
				const same = sameMediaSource(shownSrc, src);

				shownSrc = src;

				if (same && !failed()) return;

				setFailed(false);
				setBlocked(false);
				setStarted(false);
				setDuration(0);
				setBuffered([]);
			},
			{ defer: true },
		),
	);

	const applyStart = () => {
		if (!video) return;

		if (pendingStart > 0) {
			video.currentTime = pendingStart;
			setTime(pendingStart);
		}

		pendingStart = 0;

		if (pendingPlay) {
			pendingPlay = false;
			void play();
		}
	};

	const onLoadedMetadata = () => {
		if (!video) return;

		if (video.duration === Number.POSITIVE_INFINITY) {
			fixingDuration = true;
			video.currentTime = Number.MAX_SAFE_INTEGER;

			return;
		}

		setDuration(video.duration || 0);
		props.onReady?.(video);
		applyStart();
	};

	const onEmptied = () => {
		if (!playing() || failed()) return;

		pendingStart = playingKey === handoffKey() ? time() : 0;
		pendingPlay = true;
		setWaiting(true);
	};

	const onDurationChange = () => {
		if (!video) return;
		if (!Number.isFinite(video.duration)) return;

		setDuration(video.duration);

		if (fixingDuration) {
			fixingDuration = false;
			video.currentTime = 0;
			props.onReady?.(video);
			applyStart();
		}
	};

	const onTimeUpdate = () => {
		if (!video || fixingDuration || scrubbing()) return;

		setTime(video.currentTime);
		props.onTimeUpdate?.(video.currentTime);
	};

	const fail = () => {
		if (failed()) return;

		setFailed(true);
		setWaiting(false);
		pendingPlay = false;
		setPlaying(false);

		log.warn("video playback failed", {
			code: video?.error?.code ?? null,
			networkState: video?.networkState ?? null,
			mimeType: props.mimeType ?? null,
		});

		if (video) props.onReady?.(video);

		props.onError?.();
	};

	createEffect(
		on(handoffKey, (key) => {
			if (props.handoff !== "inline") return;

			onCleanup(
				onPlaybackHandoff(key, (event) => {
					if (!video) return;

					if (event.kind === "claim") {
						video.pause();

						return;
					}

					seek(event.time);

					if (event.playing) void play();
				}),
			);
		}),
	);

	const events = {
		onLoadedMetadata,
		onDurationChange,
		onTimeUpdate,
		onProgress: (event: Event & { currentTarget: HTMLVideoElement }) => {
			setBuffered(bufferedRanges(event.currentTarget));
		},
		onPlay: () => {
			playingKey = handoffKey();
			setPlaying(true);
			setStarted(true);
		},
		onEmptied,
		onPause: () => setPlaying(false),
		onEnded: () => setPlaying(false),
		onWaiting: () => setWaiting(true),
		onPlaying: () => setWaiting(false),
		onCanPlay: () => setWaiting(false),
		onSeeked: () => setWaiting(false),
		onError: fail,
		onVolumeChange: (event: Event & { currentTarget: HTMLVideoElement }) => {
			setMuted(event.currentTarget.muted);
			setVolume(event.currentTarget.volume);
		},
	};

	return {
		playing,
		started,
		time,
		duration,
		buffered,
		waiting,
		failed,
		blocked,
		muted,
		volume,
		volumeLevel,
		handoffKey,
		element: () => video,
		bindVideo: (element: FullscreenVideo) => {
			video = element;
		},
		play,
		pause,
		toggle,
		seek,
		preview,
		toggleMute,
		setLevel,
		retry,
		fail,
		block: () => setBlocked(true),
		onLoadedMetadata,
		events,
	};
};
