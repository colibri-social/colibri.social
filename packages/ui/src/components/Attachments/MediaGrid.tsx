import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { EyeIcon } from "@solar-icons/solid/bold/eye";
import { PlayIcon } from "@solar-icons/solid/bold/play";
import { StarIcon } from "@solar-icons/solid/bold/star";
import { StarIcon as StarOutlineIcon } from "@solar-icons/solid/linear/star";
import {
	createContext,
	createEffect,
	createMemo,
	createSignal,
	Index,
	type JSX,
	on,
	onCleanup,
	Show,
	useContext,
} from "solid-js";
import { AnimatedDownloadIcon } from "../../icons/animated/navigation";
import { sniffAnimation } from "../../utils/animation-sniff";
import { cx } from "../../utils/cx";
import { useGifAutoplay, useGifLoopLimit } from "../../utils/gif-loops";
import { bindPlayDemand } from "../../utils/play-demand";
import {
	appActive,
	isAnimatedSource,
	reducedMotionActive,
} from "../../utils/playback";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { UploadProgress } from "../Composer/AttachmentTray";
import type { Gif } from "../GifPicker/GifPicker";
import { missingVideoCodec } from "../Media/codec-support";
import { Video } from "../Media/Video";
import { VideoPlayer } from "../Media/VideoPlayer";
import { sameMediaSource, VideoSource } from "../Media/VideoSource";
import { Skeleton } from "../Skeleton/Skeleton";
import { Spinner } from "../Spinner/Spinner";
import { GifPlayPill } from "./GifPlayPill";
import { createPressRipple, pressSurfaceInset } from "./shared";

export type MediaKind = "image" | "video" | "gif";

export type MediaItem = {
	src: string;
	width?: number;
	height?: number;
	alt?: string;
	name?: string;
	kind?: MediaKind;
	mimeType?: string;
	poster?: string;
	duration?: string;
	spoiler?: boolean;
	previewSrc?: string;
	downloadHref?: string;
	progress?: number;
	gif?: Gif;
};

export type GifSave = {
	saved: (gif: Gif) => boolean;
	onToggle: (gif: Gif, save: boolean) => void;
};

const GifSaveContext = createContext<GifSave>();

export const GifSaveProvider = (props: {
	value: GifSave;
	children: JSX.Element;
}) => {
	return (
		<GifSaveContext.Provider value={props.value}>
			{props.children}
		</GifSaveContext.Provider>
	);
};

export const MEDIA_GRID_MAX_TILES = 10;
const FRAME_RATIO = "3 / 2";
const SINGLE_MAX_WIDTH = 416;
const SINGLE_MAX_HEIGHT = 320;
const SINGLE_MIN_ASPECT = 0.5;
const SINGLE_VIDEO_MIN_ASPECT = 0.6;
const SINGLE_MAX_ASPECT = 2.5;

const GROUPS: Record<number, number[]> = {
	1: [1],
	2: [2],
	3: [1, 2],
	4: [2, 2],
	5: [2, 3],
	6: [3, 3],
	7: [3, 4],
	8: [4, 4],
	9: [3, 3, 3],
	10: [4, 3, 3],
};

const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

const aspectOf = (item: Pick<MediaItem, "width" | "height">) => {
	return item.width && item.height ? item.width / item.height : 4 / 3;
};

const groupInto = <T,>(items: T[], sizes: number[]) => {
	let taken = 0;

	return sizes.map((size) => {
		const group = items.slice(taken, taken + size);

		taken += size;

		return group;
	});
};

const kindLabel = (kind: MediaKind | undefined) => {
	return kind === "video" ? "video" : kind === "gif" ? "GIF" : "image";
};

const MediaPill = (props: { children: JSX.Element; class?: string }) => {
	return (
		<span
			aria-hidden="true"
			class={cx(
				"pointer-events-none absolute rounded-badge bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white",
				props.class,
			)}
		>
			{props.children}
		</span>
	);
};

export type MediaFit = "cover" | "contain";

export type MediaTileProps = {
	item: MediaItem;
	index: number;
	fit?: MediaFit;
	overflow?: number;
	loading?: boolean;
	onOpen?: (index: number) => void;
	onMediaError?: MediaErrorHandler;
	onRetry?: (index: number) => void;
	onDownload?: (index: number) => void;
	onOpenInPlayer?: MediaOpenInPlayer;
	onNaturalSize?: (size: { width: number; height: number }) => void;
	class?: string;
	style?: JSX.CSSProperties;
};

export type MediaErrorHandler = (index: number) => unknown;

type MediaStatus = "ok" | "refreshing" | "broken" | "unsupported";

export type MediaPlayerProgress = (fraction: number | undefined) => void;

export type MediaOpenInPlayer = (
	index: number,
	progress: MediaPlayerProgress,
) => unknown;

type PlayerDownload = { fraction: number | undefined };

const RETRY_MIN_MS = 600;

const brokenActionClass =
	"cursor-pointer aria-disabled:pointer-events-none aria-disabled:opacity-50 rounded-control-xs border-0 bg-transparent px-1 py-0.5 text-xs font-semibold text-foreground underline-offset-2 outline-none hover:underline focus-ring";

const MediaBroken = (props: {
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

const VideoFrame = (props: {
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

const LoopingVideo = (props: {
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

const tileActionClass =
	"flex size-7 items-center justify-center rounded-control-sm bg-black/70 text-white outline-none hover:bg-black/80 focus-visible:opacity-100 focus-ring [&>svg]:size-4";

const downloadButtonClass = cx(
	tileActionClass,
	"opacity-0 group-hover/tile:opacity-100",
);

const isVideoMime = (mimeType: string | undefined) => {
	return !!mimeType?.startsWith("video/");
};

const ANIMATABLE_IMAGE_TYPES = new Set(["image/webp", "image/apng"]);

export const MediaTile = (props: MediaTileProps) => {
	const gifSave = useContext(GifSaveContext);
	const [revealed, setRevealed] = createSignal(false);
	const [loaded, setLoaded] = createSignal(false);
	const [started, setStarted] = createSignal(false);
	const [playing, setPlaying] = createSignal(false);
	const [status, setStatus] = createSignal<MediaStatus>("ok");
	const [attempt, setAttempt] = createSignal(1);
	const [retrying, setRetrying] = createSignal(false);
	let retryStartedAt = 0;
	let retryTimer: ReturnType<typeof setTimeout> | undefined;

	const tileSrc = () => {
		return props.item.kind === "video"
			? props.item.src
			: (props.item.previewSrc ?? props.item.src);
	};

	const [heldSrc, setHeldSrc] = createSignal(tileSrc());
	const [heldPoster, setHeldPoster] = createSignal(props.item.poster);

	const adoptLatest = () => {
		setHeldSrc(tileSrc());
		setHeldPoster(props.item.poster);
	};

	createEffect(
		on(
			() => [tileSrc(), props.item.poster] as const,
			([src, poster]) => {
				const replace = status() !== "ok";

				if (replace || !sameMediaSource(heldSrc(), src)) setHeldSrc(src);

				if (replace || !sameMediaSource(heldPoster(), poster)) {
					setHeldPoster(poster);
				}
			},
			{ defer: true },
		),
	);

	const displayedSrc = createMemo(() =>
		props.item.kind === "video" ? (heldPoster() ?? heldSrc()) : heldSrc(),
	);

	createEffect(
		on(
			displayedSrc,
			() => {
				setStatus("ok");
				setLoaded(false);
			},
			{ defer: true },
		),
	);

	const failMedia = async () => {
		if (props.loading || status() !== "ok") return;

		if (tileSrc() !== heldSrc() || props.item.poster !== heldPoster()) {
			adoptLatest();
			setLoaded(false);
			setAttempt((value) => value + 1);

			return;
		}

		const failedSrc = tileSrc();
		const failedAttempt = attempt();

		setStatus("refreshing");

		await Promise.resolve(props.onMediaError?.(props.index)).catch(
			() => undefined,
		);

		if (
			tileSrc() === failedSrc &&
			attempt() === failedAttempt &&
			status() === "refreshing"
		) {
			setStatus(
				props.item.kind === "video" && missingVideoCodec(props.item.mimeType)
					? "unsupported"
					: "broken",
			);
		}
	};

	const finishRetry = () => {
		clearTimeout(retryTimer);

		const wait = RETRY_MIN_MS - (performance.now() - retryStartedAt);

		if (wait <= 0) setRetrying(false);
		else retryTimer = setTimeout(() => setRetrying(false), wait);
	};

	onCleanup(() => clearTimeout(retryTimer));

	const retry = () => {
		clearTimeout(retryTimer);
		retryStartedAt = performance.now();
		setRetrying(true);
		props.onRetry?.(props.index);
		adoptLatest();
		setLoaded(false);
		setStatus("ok");
		setAttempt((value) => value + 1);
	};

	createEffect(
		on(
			appActive,
			(active, wasActive) => {
				if (active && wasActive === false && status() === "refreshing") retry();
			},
			{ defer: true },
		),
	);

	const working = () => {
		return status() === "ok";
	};

	const failed = () => {
		return status() === "broken" || status() === "unsupported";
	};

	createEffect(() => {
		if (retrying() && (loaded() || failed())) finishRetry();
	});

	const previewSrc = () => {
		return props.item.kind === "video" ? heldPoster() : heldSrc();
	};

	const mayAnimate = () => {
		if (props.item.kind === "gif") return true;
		if (props.item.kind !== "image") return false;

		return (
			ANIMATABLE_IMAGE_TYPES.has(props.item.mimeType?.toLowerCase() ?? "") ||
			isAnimatedSource(props.item.src)
		);
	};

	const [sniffed, setSniffed] = createSignal<{
		src: string;
		animated: boolean | undefined;
	}>();

	createEffect(() => {
		const src = previewSrc();

		if (!src || props.item.kind === "gif" || !mayAnimate()) return;

		void sniffAnimation(src).then((animated) => {
			if (previewSrc() === src) setSniffed({ src, animated });
		});
	});

	const animatedHint = () => {
		return mayAnimate() ? true : undefined;
	};

	const gifMaxLoops = () => {
		return mayAnimate() ? gifLoops() : undefined;
	};

	const animates = () => {
		if (props.item.kind === "gif") return true;

		const result = sniffed();

		return (
			mayAnimate() && result?.src === previewSrc() && result?.animated === true
		);
	};

	const autoplay = useGifAutoplay();

	const onDemand = () => {
		return animates() && !autoplay();
	};

	const holdForDemand = () => {
		return mayAnimate() && !autoplay();
	};

	const stopAfterLoop = () => {
		return holdForDemand() ? () => setPlaying(false) : undefined;
	};

	const videoIdle = () => {
		return onDemand() ? !playing() : undefined;
	};

	const videoMaxLoops = () => {
		if (onDemand()) return 1;

		return playing() ? undefined : gifLoops();
	};

	const imageMaxLoops = () => {
		return holdForDemand() ? 1 : gifMaxLoops();
	};

	const imagePlayback = () => {
		return holdForDemand() ? ("demand" as const) : undefined;
	};

	const showPlayToggle = () => {
		return (
			!props.loading &&
			working() &&
			animates() &&
			(reducedMotionActive() || onDemand()) &&
			appActive() &&
			!hidden() &&
			!props.overflow
		);
	};

	const press = createPressRipple();

	const hidden = () => {
		return !!props.item.spoiler && !revealed();
	};

	const inlineVideo = () => {
		return props.item.kind === "video" && !hidden() && !props.overflow;
	};

	const posterlessVideo = () => {
		return props.item.kind === "video" && !props.item.poster;
	};

	const gifLoops = useGifLoopLimit();

	const loopingGif = () => {
		return props.item.kind === "gif" && isVideoMime(props.item.mimeType);
	};

	const tileFit = (): MediaFit => {
		return hidden() ? "cover" : (props.fit ?? "cover");
	};

	const previewClass = () => {
		return cx(
			"size-full transition-opacity duration-[calc(150ms*var(--motion-scale))] motion-reduce:transition-none reduced-motion:transition-none",
			tileFit() === "contain" ? "object-contain" : "object-cover",
			loaded() ? "opacity-100" : "opacity-0",
			hidden() && "scale-110 blur-xl",
		);
	};

	const savable = () => {
		return (
			!!gifSave &&
			!!props.item.gif &&
			!props.loading &&
			working() &&
			!hidden() &&
			!props.overflow
		);
	};

	const gifSaved = () => {
		const gif = props.item.gif;

		return !!gif && !!gifSave?.saved(gif);
	};

	const toggleGif = (event: MouseEvent) => {
		const gif = props.item.gif;

		event.stopPropagation();

		if (gif) gifSave?.onToggle(gif, !gifSaved());
	};

	const downloadable = () => {
		return (
			!props.loading &&
			working() &&
			!!(props.onDownload || props.item.downloadHref) &&
			!hidden() &&
			!props.overflow
		);
	};

	const downloadLabel = () => {
		return `Download ${props.item.name ?? kindLabel(props.item.kind)}`;
	};

	const label = () => {
		if (hidden()) return `Reveal spoiler ${kindLabel(props.item.kind)}`;
		if (props.overflow) return `Show ${props.overflow} more`;

		return `Open ${kindLabel(props.item.kind)}${props.item.alt ? `: ${props.item.alt}` : ""}`;
	};

	return (
		<div
			data-media-tile=""
			data-index={props.index}
			data-media-status={status()}
			data-image-src={
				props.item.kind === "video" || props.loading || !working()
					? undefined
					: (props.item.downloadHref ?? props.item.src)
			}
			data-image-name={
				props.item.kind === "video" ? undefined : props.item.name
			}
			class={cx(
				"group/tile @container/tile relative min-h-0 min-w-0 overflow-hidden bg-muted select-none",
				props.class,
			)}
			style={props.style}
		>
			<Show when={props.loading || (!loaded() && !failed())}>
				<Skeleton class="absolute inset-0 size-full rounded-none" />
			</Show>
			<Show when={props.item.progress !== undefined}>
				<span data-media-uploading="" class="absolute inset-0 z-10">
					<UploadProgress
						progress={props.item.progress ?? 0}
						label={`Uploading ${props.item.name ?? kindLabel(props.item.kind)}`}
						sendingLabel={`Sending ${props.item.name ?? kindLabel(props.item.kind)}`}
					/>
				</span>
			</Show>
			<Show when={failed() || retrying()}>
				<MediaBroken
					kind={props.item.kind}
					name={props.item.name}
					unsupported={status() === "unsupported"}
					retrying={retrying()}
					downloadHref={props.item.downloadHref}
					onRetry={retry}
					onDownload={
						props.onDownload ? () => props.onDownload?.(props.index) : undefined
					}
					onOpenInPlayer={
						props.onOpenInPlayer
							? (progress) => props.onOpenInPlayer?.(props.index, progress)
							: undefined
					}
				/>
			</Show>
			<Show
				when={!props.loading && inlineVideo() && working() && attempt()}
				keyed
			>
				<VideoPlayer
					src={heldSrc()}
					mimeType={props.item.mimeType}
					poster={heldPoster()}
					label={props.item.alt ?? props.item.name ?? "Video"}
					fit={tileFit()}
					handoff="inline"
					class="absolute inset-0 size-full bg-muted"
					onReady={() => setLoaded(true)}
					onError={() => void failMedia()}
					onStartedChange={setStarted}
				/>
				<Show when={!started()}>
					<Show when={props.item.duration}>
						<MediaPill class="top-2 left-2 tabular-nums">
							{props.item.duration}
						</MediaPill>
					</Show>
				</Show>
			</Show>
			<Show
				when={!props.loading && !inlineVideo() && working() && attempt()}
				keyed
			>
				<button
					ref={press}
					type="button"
					class={cx(
						"absolute inset-0 block size-full border-0 bg-transparent p-0",
						pressSurfaceInset,
					)}
					onClick={() => {
						if (hidden()) {
							setRevealed(true);

							return;
						}

						props.onOpen?.(props.index);
					}}
				>
					<span class="sr-only">{label()}</span>
					<Show
						when={!loopingGif()}
						fallback={
							<LoopingVideo
								src={heldSrc()}
								mimeType={props.item.mimeType}
								poster={heldPoster()}
								paused={
									hidden() ||
									!appActive() ||
									(reducedMotionActive() && !playing())
								}
								idle={videoIdle()}
								maxLoops={videoMaxLoops()}
								onLoopsEnd={stopAfterLoop()}
								onLoad={() => setLoaded(true)}
								onError={() => void failMedia()}
								class={previewClass()}
							/>
						}
					>
						<Show
							when={!posterlessVideo()}
							fallback={
								<VideoFrame
									src={heldSrc()}
									mimeType={props.item.mimeType}
									onLoad={() => setLoaded(true)}
									onError={() => void failMedia()}
									class={previewClass()}
								/>
							}
						>
							<AnimatedImage
								animated={animatedHint()}
								maxLoops={imageMaxLoops()}
								playback={imagePlayback()}
								onLoopsEnd={stopAfterLoop()}
								playOnDemand="none"
								play={playing()}
								src={previewSrc()}
								alt=""
								draggable={false}
								onLoad={(event) => {
									setLoaded(true);

									const image = event.currentTarget;

									if (image.naturalWidth && image.naturalHeight) {
										props.onNaturalSize?.({
											width: image.naturalWidth,
											height: image.naturalHeight,
										});
									}
								}}
								onError={() => void failMedia()}
								class={previewClass()}
							/>
						</Show>
					</Show>
					<span
						aria-hidden="true"
						class="pointer-events-none absolute inset-0 hidden bg-white/6 group-hover/tile:block"
					/>
					<Show when={props.item.kind === "video" && !hidden()}>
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
						when={props.item.kind === "gif" && !hidden() && !showPlayToggle()}
					>
						<MediaPill class="bottom-2 left-2">GIF</MediaPill>
					</Show>
					<Show when={props.item.alt && !hidden() && !props.overflow}>
						<MediaPill class="right-2 bottom-2 @max-[6rem]/tile:hidden">
							ALT
						</MediaPill>
					</Show>
					<Show when={hidden()}>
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
				</button>
			</Show>
			<Show when={showPlayToggle()}>
				<GifPlayPill
					playing={playing()}
					gif={props.item.kind === "gif"}
					onToggle={() => setPlaying((value) => !value)}
				/>
			</Show>
			<Show when={savable() || downloadable()}>
				<div class="absolute top-1.5 right-1.5 flex gap-1">
					<Show when={savable()}>
						<button
							type="button"
							aria-label={gifSaved() ? "Remove saved GIF" : "Save GIF"}
							aria-pressed={gifSaved()}
							data-gif-save=""
							class={cx(
								tileActionClass,
								"cursor-pointer border-0",
								gifSaved()
									? "opacity-100"
									: "opacity-0 group-hover/tile:opacity-100 pointer-coarse:opacity-70",
							)}
							onClick={toggleGif}
						>
							<Show when={gifSaved()} fallback={<StarOutlineIcon />}>
								<StarIcon class="text-warning" />
							</Show>
						</button>
					</Show>
					<Show when={downloadable()}>
						<Show
							when={props.onDownload}
							fallback={
								<a
									href={props.item.downloadHref}
									download={props.item.name ?? ""}
									aria-label={downloadLabel()}
									data-icon-host=""
									data-media-download=""
									class={downloadButtonClass}
								>
									<AnimatedDownloadIcon />
								</a>
							}
						>
							{(download) => (
								<button
									type="button"
									aria-label={downloadLabel()}
									data-icon-host=""
									data-media-download=""
									class={cx(downloadButtonClass, "cursor-pointer border-0")}
									onClick={() => download()(props.index)}
								>
									<AnimatedDownloadIcon />
								</button>
							)}
						</Show>
					</Show>
				</div>
			</Show>
		</div>
	);
};

export type MediaGridProps = {
	items: MediaItem[];
	onOpen?: (index: number) => void;
	onMediaError?: MediaErrorHandler;
	onRetry?: (index: number) => void;
	onDownload?: (index: number) => void;
	onOpenInPlayer?: MediaOpenInPlayer;
	loading?: boolean;
	maxTiles?: number;
	class?: string;
	radiusClass?: string;
};

export const MediaGrid = (props: MediaGridProps) => {
	const max = () => {
		return Math.min(
			props.maxTiles ?? MEDIA_GRID_MAX_TILES,
			MEDIA_GRID_MAX_TILES,
		);
	};

	const shown = () => {
		return props.items.slice(0, max());
	};

	const overflow = () => {
		return Math.max(0, props.items.length - max());
	};

	const radius = () => {
		return props.radiusClass ?? "rounded-control-lg";
	};

	const groups = () => {
		return groupInto(
			shown().map((item, index) => ({ item, index })),
			GROUPS[shown().length] ?? [shown().length],
		);
	};

	const columns = () => {
		return shown().length === 3;
	};

	return (
		<Show
			when={shown().length > 1}
			fallback={
				<Show when={shown()[0]}>
					{(item) => {
						const [natural, setNatural] =
							createSignal<Pick<MediaItem, "width" | "height">>();

						const known = () => {
							return !!item().width && !!item().height;
						};

						const size = () => {
							return known() ? item() : (natural() ?? item());
						};

						const naturalAspect = () => {
							return aspectOf(size());
						};

						const wide = () => {
							return naturalAspect() > SINGLE_MAX_ASPECT;
						};

						const aspect = () => {
							return clamp(
								naturalAspect(),
								item().kind === "video"
									? SINGLE_VIDEO_MIN_ASPECT
									: SINGLE_MIN_ASPECT,
								SINGLE_MAX_ASPECT,
							);
						};

						const tileWidth = () => {
							const { width, height } = size();
							const limits = [SINGLE_MAX_WIDTH, SINGLE_MAX_HEIGHT * aspect()];

							if (width && height) limits.push(width, height * aspect());

							return Math.min(...limits);
						};

						const maxWidth = () => {
							return wide() && size().width
								? `${size().width}px`
								: `${tileWidth()}px`;
						};

						const tileStyle = (): JSX.CSSProperties => {
							if (!wide()) return { "aspect-ratio": String(aspect()) };

							return {
								"aspect-ratio": String(naturalAspect()),
								"min-height": `${tileWidth() / SINGLE_MAX_ASPECT}px`,
							};
						};

						return (
							<div
								data-media-grid=""
								data-media-wide={wide() ? "" : undefined}
								class={cx("w-full", props.class)}
								style={{ "max-width": maxWidth() }}
							>
								<MediaTile
									item={item()}
									index={0}
									fit="contain"
									loading={props.loading}
									onOpen={props.onOpen}
									onMediaError={props.onMediaError}
									onRetry={props.onRetry}
									onDownload={props.onDownload}
									onOpenInPlayer={props.onOpenInPlayer}
									onNaturalSize={known() ? undefined : setNatural}
									class={cx("w-full", radius())}
									style={tileStyle()}
								/>
							</div>
						);
					}}
				</Show>
			}
		>
			<div
				data-media-grid=""
				class={cx(
					"flex w-full gap-0.5 overflow-hidden",
					columns() ? "flex-row" : "flex-col",
					radius(),
					props.class,
				)}
				style={{
					"max-width": `${SINGLE_MAX_WIDTH}px`,
					"aspect-ratio": FRAME_RATIO,
				}}
			>
				<Index each={groups()}>
					{(group) => (
						<div
							class={cx(
								"flex min-h-0 min-w-0 flex-1 gap-0.5",
								columns() ? "flex-col" : "flex-row",
							)}
						>
							<Index each={group()}>
								{(tile) => (
									<MediaTile
										item={tile().item}
										index={tile().index}
										loading={props.loading}
										onOpen={props.onOpen}
										onMediaError={props.onMediaError}
										onRetry={props.onRetry}
										onDownload={props.onDownload}
										onOpenInPlayer={props.onOpenInPlayer}
										class="flex-1"
										overflow={
											overflow() > 0 && tile().index === max() - 1
												? overflow() + 1
												: undefined
										}
									/>
								)}
							</Index>
						</div>
					)}
				</Index>
			</div>
		</Show>
	);
};

export type MediaGridSkeletonProps = {
	items?: Pick<MediaItem, "width" | "height">[];
	count?: number;
	class?: string;
	radiusClass?: string;
};

export const MediaGridSkeleton = (props: MediaGridSkeletonProps) => {
	const items = (): MediaItem[] => {
		return (
			props.items ??
			Array.from({ length: props.count ?? 1 }, () => ({
				width: SINGLE_MAX_WIDTH,
				height: (SINGLE_MAX_WIDTH * 3) / 4,
			}))
		).map((item) => ({ ...item, src: "" }));
	};

	return (
		<MediaGrid
			items={items()}
			loading
			class={props.class}
			radiusClass={props.radiusClass}
		/>
	);
};
