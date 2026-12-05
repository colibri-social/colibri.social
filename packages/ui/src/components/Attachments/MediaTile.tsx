import {
	createEffect,
	createMemo,
	createSignal,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { sniffAnimation } from "../../utils/animation-sniff";
import { cx } from "../../utils/cx";
import { useGifAutoplay, useGifLoopLimit } from "../../utils/gif-loops";
import {
	appActive,
	isAnimatedSource,
	reducedMotionActive,
} from "../../utils/playback";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { UploadProgress } from "../Composer/AttachmentTray";
import { missingVideoCodec } from "../Media/codec-support";
import { VideoPlayer } from "../Media/VideoPlayer";
import { sameMediaSource } from "../Media/VideoSource";
import { Skeleton } from "../Skeleton/Skeleton";
import { GifPlayPill } from "./GifPlayPill";
import { MediaTileActions } from "./MediaTileActions";
import {
	kindLabel,
	type MediaFit,
	MediaPill,
	type MediaTileProps,
} from "./media-shared";
import {
	LoopingVideo,
	MediaBroken,
	MediaTileOverlays,
	VideoFrame,
} from "./media-tile-parts";
import { createPressRipple, pressSurfaceInset } from "./shared";

type MediaStatus = "ok" | "refreshing" | "waiting" | "broken" | "unsupported";

const RETRY_MIN_MS = 600;
const LOCAL_SOURCE_WAIT_MS = 30_000;

const isLocalSource = (src: string | undefined) => {
	return !!src?.startsWith("blob:");
};

const isVideoMime = (mimeType: string | undefined) => {
	return !!mimeType?.startsWith("video/");
};

const ANIMATABLE_IMAGE_TYPES = new Set(["image/webp", "image/apng"]);

export const MediaTile = (props: MediaTileProps) => {
	const [revealed, setRevealed] = createSignal(false);
	const [loaded, setLoaded] = createSignal(false);
	const [started, setStarted] = createSignal(false);
	const [playing, setPlaying] = createSignal(false);
	const [status, setStatus] = createSignal<MediaStatus>("ok");
	const [attempt, setAttempt] = createSignal(1);
	const [retrying, setRetrying] = createSignal(false);
	let retryStartedAt = 0;
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let waitTimer: ReturnType<typeof setTimeout> | undefined;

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

				if (status() === "waiting") {
					setLoaded(false);
					setStatus("ok");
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

	const brokenStatus = (): MediaStatus => {
		return props.item.kind === "video" && missingVideoCodec(props.item.mimeType)
			? "unsupported"
			: "broken";
	};

	const waitForServerSource = () => {
		const waitingSrc = heldSrc();

		clearTimeout(waitTimer);
		setLoaded(false);
		setStatus("waiting");

		waitTimer = setTimeout(() => {
			if (status() === "waiting" && heldSrc() === waitingSrc) {
				setStatus(brokenStatus());
			}
		}, LOCAL_SOURCE_WAIT_MS);
	};

	const failMedia = async () => {
		if (props.loading || status() !== "ok") return;

		if (tileSrc() !== heldSrc() || props.item.poster !== heldPoster()) {
			adoptLatest();
			setLoaded(false);
			setAttempt((value) => value + 1);

			return;
		}

		if (isLocalSource(heldSrc())) {
			waitForServerSource();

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
			setStatus(brokenStatus());
		}
	};

	const finishRetry = () => {
		clearTimeout(retryTimer);

		const wait = RETRY_MIN_MS - (performance.now() - retryStartedAt);

		if (wait <= 0) setRetrying(false);
		else retryTimer = setTimeout(() => setRetrying(false), wait);
	};

	onCleanup(() => {
		clearTimeout(retryTimer);
		clearTimeout(waitTimer);
	});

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

	const actionable = () => {
		return !props.loading && working() && !hidden() && !props.overflow;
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
			data-media-src={
				props.loading || !(working() || status() === "unsupported")
					? undefined
					: (props.item.downloadHref ?? props.item.src)
			}
			data-media-name={props.item.name}
			data-media-kind={props.item.kind === "video" ? "video" : "image"}
			data-media-type={props.item.mimeType}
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
					<MediaTileOverlays
						kind={props.item.kind}
						alt={props.item.alt}
						hidden={hidden()}
						overflow={props.overflow}
						showPlayToggle={showPlayToggle()}
					/>
				</button>
			</Show>
			<Show when={showPlayToggle()}>
				<GifPlayPill
					playing={playing()}
					gif={props.item.kind === "gif"}
					onToggle={() => setPlaying((value) => !value)}
				/>
			</Show>
			<MediaTileActions
				item={props.item}
				index={props.index}
				active={actionable()}
				onDownload={props.onDownload}
			/>
		</div>
	);
};
