import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { EyeIcon } from "@solar-icons/solid/bold/eye";
import { PlayIcon } from "@solar-icons/solid/bold/play";
import { createEffect, createSignal, on, onCleanup, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { bindPlayDemand } from "../../utils/play-demand";
import { UploadProgress } from "../Composer/AttachmentTray";
import { Video } from "../Media/Video";
import { VideoSource } from "../Media/VideoSource";
import { Spinner } from "../Spinner/Spinner";
import {
	kindLabel,
	type MediaKind,
	MediaPill,
	type MediaPlayerProgress,
} from "./media-shared";

type PlayerDownload = { fraction: number | undefined };

const brokenActionClass =
	"cursor-pointer aria-disabled:pointer-events-none aria-disabled:opacity-50 rounded-control-xs border-0 bg-transparent px-1 py-0.5 text-xs font-semibold text-foreground underline-offset-2 outline-none hover:underline focus-ring";

export const MediaBroken = (props: {
	kind: MediaKind | undefined;
	name: string | undefined;
	unsupported: boolean;
	retrying: boolean;
	downloadHref?: string;
	onRetry: () => void;
	onDownload?: () => void;
	onOpenInPlayer?: (progress: MediaPlayerProgress) => unknown;
}) => {
	const [download, setDownload] = createSignal<PlayerDownload>();

	const subject = () => {
		return props.name ?? kindLabel(props.kind);
	};

	const openInPlayer = async (
		open: (progress: MediaPlayerProgress) => unknown,
	) => {
		if (download()) return;

		setDownload({ fraction: 0 });

		try {
			await open((fraction) => setDownload({ fraction }));
		} finally {
			setDownload(undefined);
		}
	};

	const message = () => {
		if (props.retrying) return `Loading this ${kindLabel(props.kind)}`;

		return props.unsupported
			? "This video can't play in Colibri"
			: `Couldn't load this ${kindLabel(props.kind)}`;
	};

	return (
		<div
			data-media-error=""
			data-media-unsupported={props.unsupported ? "" : undefined}
			data-media-retrying={props.retrying ? "" : undefined}
			aria-busy={props.retrying ? "true" : undefined}
			class="@container absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-muted p-2 text-center text-muted-foreground"
		>
			<span aria-hidden="true" class="[&>svg]:size-5">
				<Show when={props.retrying} fallback={<DangerTriangleIcon />}>
					<Spinner />
				</Show>
			</span>
			<span class="sr-only @min-[140px]:not-sr-only @min-[140px]:text-xs @min-[140px]:font-medium">
				{message()}
			</span>
			<Show when={!props.unsupported}>
				<button
					type="button"
					data-media-retry=""
					aria-disabled={props.retrying ? "true" : undefined}
					class={brokenActionClass}
					onClick={() => {
						if (!props.retrying) props.onRetry();
					}}
				>
					Try again
				</button>
			</Show>
			<Show when={props.kind === "video" && props.onOpenInPlayer}>
				{(open) => (
					<button
						type="button"
						data-media-open-player=""
						aria-disabled={props.retrying ? "true" : undefined}
						class={brokenActionClass}
						onClick={() => {
							if (!props.retrying) void openInPlayer(open());
						}}
					>
						Open in video player
					</button>
				)}
			</Show>
			<Show
				when={props.unsupported && (props.onDownload || props.downloadHref)}
			>
				<Show
					when={props.onDownload}
					fallback={
						<a
							href={props.downloadHref}
							download={props.name ?? ""}
							data-media-broken-download=""
							class={cx(brokenActionClass, "no-underline")}
						>
							Download
						</a>
					}
				>
					{(download) => (
						<button
							type="button"
							data-media-broken-download=""
							class={brokenActionClass}
							onClick={() => download()()}
						>
							Download
						</button>
					)}
				</Show>
			</Show>
			<Show when={download()}>
				{(state) => (
					<span data-media-player-download="" class="contents">
						<UploadProgress
							progress={state().fraction ?? 1}
							label={`Downloading ${subject()}`}
							sendingLabel={
								state().fraction === undefined
									? `Downloading ${subject()}`
									: `Opening ${subject()}`
							}
						/>
					</span>
				)}
			</Show>
		</div>
	);
};

export const VideoFrame = (props: {
	src: string;
	mimeType?: string;
	class?: string;
	onLoad: () => void;
	onError: () => void;
}) => {
	return (
		<Video
			tabindex={-1}
			muted
			playsinline
			preload="metadata"
			class={props.class}
			onLoadedData={() => props.onLoad()}
			onError={() => props.onError()}
		>
			<VideoSource
				src={props.src}
				mimeType={props.mimeType}
				onError={props.onError}
			/>
		</Video>
	);
};

export const LoopingVideo = (props: {
	src: string;
	mimeType?: string;
	poster?: string;
	paused: boolean;
	idle?: boolean;
	maxLoops?: number;
	class?: string;
	onLoad: () => void;
	onError: () => void;
	onLoopsEnd?: () => void;
}) => {
	const [element, setElement] = createSignal<HTMLVideoElement>();
	const [exhausted, setExhausted] = createSignal(false);
	const [demand, setDemand] = createSignal(false);
	let plays = 0;

	createEffect(
		on([() => props.src, () => props.maxLoops], () => {
			plays = 0;
			setExhausted(false);
		}),
	);

	createEffect(() => {
		const host = element()?.parentElement;

		if (!host || !props.maxLoops || props.idle !== undefined) return;

		onCleanup(bindPlayDemand(host, setDemand));
	});

	const wantsPlay = () => {
		return demand() || props.idle === false;
	};

	createEffect(
		on(
			wantsPlay,
			(wanted) => {
				const video = element();

				if (!wanted || !video) return;
				if (!exhausted() && props.idle === undefined) return;

				if (props.idle !== undefined) {
					plays = 0;
					setExhausted(false);
				}

				video.currentTime = 0;
			},
			{ defer: true },
		),
	);

	createEffect(() => {
		const video = element();

		if (!video) return;

		const resting = exhausted() || !!props.idle;

		if (props.paused || (resting && !demand())) video.pause();
		else void video.play().catch(() => undefined);
	});

	const replayOrStop = (video: HTMLVideoElement) => {
		plays += 1;

		if (plays < (props.maxLoops ?? 0)) {
			video.currentTime = 0;
			void video.play().catch(() => undefined);

			return;
		}

		setExhausted(true);
		props.onLoopsEnd?.();
	};

	return (
		<Video
			ref={setElement}
			tabindex={-1}
			muted
			loop={!props.maxLoops || exhausted()}
			onEnded={(event) => replayOrStop(event.currentTarget)}
			playsinline
			autoplay={!props.paused && !props.idle}
			preload="auto"
			poster={props.poster}
			class={props.class}
			onLoadedData={() => props.onLoad()}
			onError={() => props.onError()}
		>
			<VideoSource
				src={props.src}
				mimeType={props.mimeType}
				onError={props.onError}
			/>
		</Video>
	);
};

export const MediaTileOverlays = (props: {
	kind: MediaKind | undefined;
	alt: string | undefined;
	hidden: boolean;
	overflow: number | undefined;
	showPlayToggle: boolean;
}) => {
	return (
		<>
			<span
				aria-hidden="true"
				class="pointer-events-none absolute inset-0 hidden bg-white/6 group-hover/tile:block"
			/>
			<Show when={props.kind === "video" && !props.hidden}>
				<span
					aria-hidden="true"
					class="pointer-events-none absolute inset-0 flex items-center justify-center"
				>
					<span class="flex size-12 items-center justify-center rounded-full bg-black/65 text-white [&>svg]:size-6">
						<PlayIcon />
					</span>
				</span>
			</Show>
			<Show
				when={props.kind === "gif" && !props.hidden && !props.showPlayToggle}
			>
				<MediaPill class="bottom-2 left-2">GIF</MediaPill>
			</Show>
			<Show when={props.alt && !props.hidden && !props.overflow}>
				<MediaPill class="right-2 bottom-2 @max-[6rem]/tile:hidden">
					ALT
				</MediaPill>
			</Show>
			<Show when={props.hidden}>
				<span
					aria-hidden="true"
					class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25"
				>
					<span class="flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-sm font-semibold text-white [&>svg]:size-4">
						<EyeIcon />
						Spoiler
					</span>
				</span>
			</Show>
			<Show when={props.overflow}>
				<span
					aria-hidden="true"
					data-media-overflow=""
					class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/55 text-2xl font-bold text-white"
				>
					+{props.overflow}
				</span>
			</Show>
		</>
	);
};
