import {
	createEffect,
	createSignal,
	type JSX,
	mergeProps,
	on,
	onCleanup,
	Show,
	splitProps,
	untrack,
} from "solid-js";
import {
	freshAnimationUrl,
	knownAnimation,
	sniffAnimation,
	sniffLoopDuration,
} from "../../utils/animation-sniff";
import { useGifAutoplay, useGifLoopLimit } from "../../utils/gif-loops";
import { createOnScreen } from "../../utils/on-screen";
import { bindPlayDemand } from "../../utils/play-demand";
import {
	appActive,
	isAnimatedSource,
	reducedMotionActive,
} from "../../utils/playback";
import { drawFrame } from "./animated-frame";
import { createLoopTimer } from "./loop-timer";

export type PlayOnDemand = "hover" | "none";

export type AnimatedImagePlayback = "auto" | "demand";

export const MEDIA_PLAY_HOST = "data-media-play-host";

export type AnimatedImageProps = JSX.ImgHTMLAttributes<HTMLImageElement> & {
	animated?: boolean;
	playOnDemand?: PlayOnDemand;
	playback?: AnimatedImagePlayback;
	frameSize?: number;
	play?: boolean;
	maxLoops?: number;
	onLoopsEnd?: () => void;
	ref?: (element: HTMLImageElement) => void;
};

const IMAGE_ONLY_PROPS = [
	"src",
	"srcset",
	"sizes",
	"loading",
	"decoding",
	"crossOrigin",
	"referrerPolicy",
	"alt",
	"width",
	"height",
	"draggable",
	"onLoad",
	"onError",
	"style",
] as const;

const hideStyle = (
	style: JSX.CSSProperties | string | undefined,
	hidden: boolean,
): JSX.CSSProperties | string | undefined => {
	if (!hidden) return style;
	if (typeof style === "string") return `${style};display:none`;

	return { ...style, display: "none" };
};

const playHostOf = (element: HTMLImageElement, demandOnly: boolean) => {
	return (
		(demandOnly
			? element.parentElement?.closest<HTMLElement>(`[${MEDIA_PLAY_HOST}]`)
			: undefined) ?? element.parentElement
	);
};

export const AnimatedImage = (props: AnimatedImageProps) => {
	const merged = mergeProps({ playOnDemand: "hover" as PlayOnDemand }, props);

	const [local, imageProps, shared] = splitProps(
		merged,
		[
			"animated",
			"playOnDemand",
			"playback",
			"frameSize",
			"play",
			"maxLoops",
			"onLoopsEnd",
			"ref",
		],
		IMAGE_ONLY_PROPS,
	);

	const [image, setImage] = createSignal<HTMLImageElement>();
	const [loadedSrc, setLoadedSrc] = createSignal<string>();
	const [demand, setDemand] = createSignal(false);
	const autoplay = useGifAutoplay();
	const loopLimit = useGifLoopLimit();
	let disposed = false;

	const maxLoops = () => {
		if (local.maxLoops !== undefined) return local.maxLoops;

		return local.playback === "demand" ? undefined : loopLimit();
	};

	onCleanup(() => {
		disposed = true;
	});

	const [stillSrc, setStillSrc] = createSignal<string>();

	createEffect(() => {
		const src = imageProps.src;

		if (!src || local.animated !== true || isAnimatedSource(src)) return;

		void sniffAnimation(src).then((animated) => {
			if (!disposed && animated === false && imageProps.src === src) {
				setStillSrc(src);
			}
		});
	});

	const knownStill = (src: string | undefined) => {
		return (
			!!src &&
			local.animated === true &&
			!isAnimatedSource(src) &&
			knownAnimation(src) === false
		);
	};

	const candidate = () => {
		const src = imageProps.src;

		return (
			(local.animated ?? isAnimatedSource(src)) &&
			stillSrc() !== src &&
			!knownStill(src)
		);
	};

	const [loopMs, setLoopMs] = createSignal<number>();
	const [exhausted, setExhausted] = createSignal(false);
	const [replaySrc, setReplaySrc] = createSignal<string>();

	const shownSrc = () => {
		return replaySrc() ?? imageProps.src;
	};

	const releaseReplay = () => {
		const previous = replaySrc();

		setReplaySrc(undefined);

		if (previous) URL.revokeObjectURL(previous);
	};

	onCleanup(() => {
		const current = untrack(replaySrc);

		if (current) URL.revokeObjectURL(current);
	});

	createEffect(() => {
		const src = imageProps.src;
		const limit = maxLoops();

		setLoopMs(undefined);
		setExhausted(false);
		untrack(releaseReplay);

		if (!src || !limit || !candidate()) return;

		void sniffLoopDuration(src).then((ms) => {
			if (!disposed && imageProps.src === src) setLoopMs(ms);
		});
	});

	const demandOnly = () => {
		return local.playback === "demand";
	};

	const paused = () => {
		return (
			candidate() &&
			(!appActive() ||
				((demandOnly() ||
					!autoplay() ||
					reducedMotionActive() ||
					exhausted()) &&
					!local.play &&
					!demand()))
		);
	};

	const frameSrc = () => {
		const src = imageProps.src;

		return paused() && src && loadedSrc() === shownSrc() ? src : undefined;
	};

	const wantsPlay = () => {
		return !!local.play || demand();
	};

	const onScreen = createOnScreen(() => {
		return maxLoops() && candidate() ? image() : undefined;
	});

	const loopTimer = createLoopTimer(() => {
		setExhausted(true);
		local.onLoopsEnd?.();
	});

	createEffect(() => {
		const ms = loopMs();
		const limit = maxLoops();

		loopTimer.enterRound([shownSrc(), ms, limit, demandOnly() && wantsPlay()]);

		if (!ms || !limit || exhausted() || paused() || !onScreen()) return;
		if (loadedSrc() !== shownSrc()) return;

		loopTimer.run(ms * limit);
		onCleanup(loopTimer.hold);
	});

	createEffect(
		on(
			wantsPlay,
			(wanted) => {
				const src = imageProps.src;
				const restart = exhausted() || (demandOnly() && !!maxLoops());

				if (!wanted || !restart || !src || !candidate()) return;

				if (demandOnly()) setExhausted(false);

				void freshAnimationUrl(src).then((url) => {
					if (!url) return;

					if (disposed || imageProps.src !== src || !wantsPlay()) {
						URL.revokeObjectURL(url);

						return;
					}

					const previous = replaySrc();

					setReplaySrc(url);

					if (previous) URL.revokeObjectURL(previous);
				});
			},
			{ defer: true },
		),
	);

	let announcedSrc: string | undefined;

	const announceLoad = (event: Event) => {
		if (disposed) return;

		const src = imageProps.src;

		setLoadedSrc(shownSrc());

		if (announcedSrc === src) return;

		announcedSrc = src;

		const handler = imageProps.onLoad;

		if (typeof handler === "function") {
			handler(
				event as Event & {
					currentTarget: HTMLImageElement;
					target: Element;
				},
			);
		}
	};

	const markLoaded = (element: HTMLImageElement) => {
		if (disposed) return;

		const src = shownSrc();

		if (!src || (src === imageProps.src && announcedSrc === src)) return;
		if (element.getAttribute("src") !== src) return;

		if (element.complete && element.naturalWidth > 0) {
			element.dispatchEvent(new Event("load"));
		}
	};

	createEffect(
		on(
			shownSrc,
			() => {
				const element = image();

				if (element) queueMicrotask(() => markLoaded(element));
			},
			{ defer: true },
		),
	);

	const [placed, setPlaced] = createSignal<HTMLImageElement>();

	createEffect(() => {
		const element = image();

		if (!element || element.isConnected) {
			setPlaced(element);

			return;
		}

		queueMicrotask(() => {
			if (!disposed) setPlaced(element);
		});
	});

	createEffect(() => {
		const element = placed();

		if (!element) return;

		const host = playHostOf(element, demandOnly());

		const hoverable =
			local.playOnDemand === "hover" || (!!maxLoops() && !demandOnly());

		if (!host || !hoverable || !candidate()) return;

		onCleanup(bindPlayDemand(host, setDemand));
	});

	return (
		<>
			<Show when={frameSrc()} keyed>
				{(src) => (
					<canvas
						{...(shared as JSX.CanvasHTMLAttributes<HTMLCanvasElement>)}
						ref={(canvas) => {
							createEffect(() => {
								const element = image();

								if (element?.src) drawFrame(canvas, element, local.frameSize);
							});
						}}
						role={imageProps.alt ? "img" : undefined}
						aria-label={imageProps.alt || undefined}
						aria-hidden={imageProps.alt ? undefined : "true"}
						data-animated-image="paused"
						data-src={src}
						style={imageProps.style}
					/>
				)}
			</Show>
			<img
				{...shared}
				ref={(element) => {
					setImage(element);
					local.ref?.(element);
					queueMicrotask(() => markLoaded(element));
				}}
				src={shownSrc()}
				srcset={replaySrc() ? undefined : imageProps.srcset}
				sizes={imageProps.sizes}
				loading={imageProps.loading}
				decoding={imageProps.decoding}
				crossOrigin={imageProps.crossOrigin}
				referrerPolicy={imageProps.referrerPolicy}
				alt={imageProps.alt}
				width={imageProps.width}
				height={imageProps.height}
				draggable={imageProps.draggable}
				data-animated-image={
					candidate() ? (frameSrc() ? "hidden" : "playing") : undefined
				}
				style={hideStyle(imageProps.style, !!frameSrc())}
				onLoad={announceLoad}
				onError={(event) => {
					if (disposed) return;

					announcedSrc = undefined;
					setLoadedSrc(undefined);

					const handler = imageProps.onError;

					if (typeof handler === "function") handler(event);
				}}
			/>
		</>
	);
};
