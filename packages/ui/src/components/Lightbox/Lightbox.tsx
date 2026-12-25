import {
	batch,
	createEffect,
	createSignal,
	on,
	onCleanup,
	Show,
} from "solid-js";
import { Portal } from "solid-js/web";
import { motionScale, prefersReducedMotion } from "../../utils/motion";
import { holdLightboxCover } from "../Media/media-cover";
import {
	hasLightboxActions,
	LightboxActionsDrawer,
} from "./LightboxActionsDrawer";
import { LightboxAltText } from "./LightboxAltText";
import {
	createLightboxShare,
	LightboxChrome,
	LightboxScrim,
} from "./LightboxChrome";
import { LightboxNav } from "./LightboxNav";
import { LightboxStage } from "./LightboxStage";
import { clamp, SLIDE_GAP } from "./lightbox-geometry";
import { createLightboxGestures } from "./lightbox-gestures";
import { createLightboxKeyboard } from "./lightbox-keyboard";
import { createLightboxLayout } from "./lightbox-layout";
import { isVideo, kindNoun } from "./lightbox-media";
import { createSpringRunner, settle } from "./lightbox-springs";
import {
	createLightboxTransition,
	type LightboxPhase,
} from "./lightbox-transition";
import type { LightboxProps } from "./lightbox-types";
import { createLightboxZoom } from "./lightbox-zoom";

export type { LightboxAuthor, LightboxProps } from "./lightbox-types";
export { LIGHTBOX_ZOOM } from "./lightbox-zoom";

const CHROME_IDLE_MS = 2500;

export const mediaTileOrigin = (container: () => HTMLElement | undefined) => {
	return (index: number) =>
		container()?.querySelector<HTMLElement>(
			`[data-media-tile][data-index="${index}"]`,
		) ?? null;
};

export const createLightbox = (options: { defaultIndex?: number } = {}) => {
	const [open, setOpen] = createSignal(false);
	const [index, setIndex] = createSignal(options.defaultIndex ?? 0);

	return {
		open,
		index,
		show: (next: number) =>
			batch(() => {
				setIndex(next);
				setOpen(true);
			}),
		close: () => setOpen(false),
		props: {
			get open() {
				return open();
			},
			onOpenChange: setOpen,
			get index() {
				return index();
			},
			onIndexChange: setIndex,
		},
	};
};

export const Lightbox = (props: LightboxProps) => {
	const [phase, setPhase] = createSignal<LightboxPhase>("closed");

	const [internalIndex, setInternalIndex] = createSignal(
		props.index ?? props.defaultIndex ?? 0,
	);

	const layout = createLightboxLayout(props);
	const { viewport, desktop, fittedRect } = layout;
	const [swipeX, setSwipeX] = createSignal(0);
	const [dismissY, setDismissY] = createSignal(0);
	const [zoom, setZoom] = createSignal(1);
	const [pan, setPan] = createSignal({ x: 0, y: 0 });
	const [zoomAnimating, setZoomAnimating] = createSignal(false);
	const [chrome, setChrome] = createSignal(true);
	const [altExpanded, setAltExpanded] = createSignal(false);
	const [actionsOpen, setActionsOpen] = createSignal(false);
	const springRunner = createSpringRunner();
	let root: HTMLDivElement | undefined;
	let closeButton: HTMLButtonElement | undefined;
	let chromeTimer: ReturnType<typeof setTimeout> | undefined;

	const index = () => {
		return clamp(internalIndex(), 0, props.items.length - 1);
	};

	const item = () => {
		return props.items[index()];
	};

	const count = () => {
		return props.items.length;
	};

	const mounted = () => {
		return phase() !== "closed";
	};

	const zoomed = () => {
		return zoom() > 1.01;
	};

	const currentIsVideo = () => {
		return isVideo(item());
	};

	const hasImageActions = () => {
		return hasLightboxActions(props, index(), isVideo(item()));
	};

	createEffect(() => {
		if (mounted()) onCleanup(holdLightboxCover());
	});

	createEffect(
		on(
			() => props.index,
			(next) => {
				if (next !== undefined) setInternalIndex(next);
			},
		),
	);

	const setIndex = (next: number) => {
		const bounded = clamp(next, 0, count() - 1);

		if (bounded === index()) return;

		batch(() => {
			setInternalIndex(bounded);
			setZoom(1);
			setPan({ x: 0, y: 0 });
			setAltExpanded(false);
		});

		props.onIndexChange?.(bounded);
	};

	const scheduleChromeHide = () => {
		clearTimeout(chromeTimer);

		if (!desktop()) return;

		chromeTimer = setTimeout(() => {
			if (root?.querySelector("[data-lightbox-chrome]:focus-within")) return;

			setChrome(false);
		}, CHROME_IDLE_MS * motionScale());
	};

	const transition = createLightboxTransition({
		open: () => props.open,
		phase,
		setPhase,
		index,
		originElement: (target) => props.getOriginElement?.(target),
		originRect: () => props.originRect,
		viewport,
		onResize: layout.onResize,
		fittedRect,
		zoomed,
		swipeX,
		setSwipeX,
		dismissY,
		setDismissY,
		setZoom,
		setPan,
		setChrome,
		setActionsOpen,
		springRunner,
		focusOnOpen: () => closeButton?.focus({ preventScroll: true }),
		onOpened: scheduleChromeHide,
	});

	const requestClose = () => {
		return props.onOpenChange(false);
	};

	onCleanup(() => {
		springRunner.stopSpring();
		clearTimeout(chromeTimer);
	});

	createEffect(() => {
		if (!mounted()) return;

		for (const neighbor of [index() - 1, index() + 1]) {
			const entry = props.items[neighbor];

			if (!entry || isVideo(entry)) continue;

			const image = new Image();

			image.src = entry.src;
		}
	});

	const onRootPointerMove = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return;

		setChrome(true);
		scheduleChromeHide();
	};

	const go = (direction: -1 | 1, velocity = 0) => {
		const next = index() + direction;

		if (next < 0 || next >= count() || phase() !== "open") return;

		const distance = viewport().width + SLIDE_GAP;
		const reduced = prefersReducedMotion();

		const carried = reduced
			? 0
			: clamp(swipeX() + direction * distance, -distance, distance);

		springRunner.stopChannel("main");

		batch(() => {
			setIndex(next);
			setSwipeX(carried);
		});

		if (!reduced) {
			void springRunner.runSpring(carried, 0, settle, setSwipeX, velocity);
		}
	};

	const zoomControls = createLightboxZoom({
		index,
		viewport,
		fittedRect,
		zoom,
		setZoom,
		pan,
		setPan,
		zoomed,
		zoomAnimating,
		setZoomAnimating,
		currentIsVideo,
	});

	const gestures = createLightboxGestures({
		phase,
		index,
		count,
		viewport,
		desktop,
		zoom,
		setZoom,
		pan,
		setPan,
		zoomed,
		setZoomAnimating,
		swipeX,
		setSwipeX,
		dismissY,
		setDismissY,
		setChrome,
		currentIsVideo,
		hasImageActions,
		openActions: () => setActionsOpen(true),
		go,
		requestClose,
		springRunner,
		zoomControls,
	});

	const onKeyDown = createLightboxKeyboard({
		root: () => root,
		go,
		requestClose: () => {
			if (!isVideo(item())) transition.focusMessage();

			requestClose();
		},
		setChrome,
		scheduleChromeHide,
	});

	const { copied, share } = createLightboxShare(props, index);

	const dialogLabel = () => {
		if (props.label) return props.label;

		const noun = kindNoun(item());
		const position = count() > 1 ? ` ${index() + 1} of ${count()}` : "";
		const from = props.author ? ` from ${props.author.name}` : "";

		return `${noun}${position}${from}`;
	};

	const chromeOpacity = () => {
		return phase() === "open" && chrome() && transition.dismissRatio() < 0.05
			? 1
			: 0;
	};

	const bindRoot = (element: HTMLDivElement) => {
		root = element;
		gestures.trackPointerKind(element);
	};

	return (
		<Show when={mounted() && item()}>
			<Portal>
				<div
					ref={bindRoot}
					role="dialog"
					aria-modal="true"
					aria-label={dialogLabel()}
					data-lightbox=""
					data-phase={phase()}
					data-zoomed={zoomed() || undefined}
					data-index={index()}
					tabindex="-1"
					class="fixed inset-0 z-[70] overflow-hidden text-white outline-none select-none [-webkit-touch-callout:none]"
					onKeyDown={onKeyDown}
					onPointerMove={onRootPointerMove}
				>
					<div
						aria-hidden="true"
						data-lightbox-backdrop=""
						class="absolute inset-0 bg-black/95"
						style={{ opacity: transition.backdropOpacity() }}
					/>
					<LightboxStage
						items={props.items}
						onCopyImage={props.onCopyImage}
						onDownloadImage={props.onDownloadImage}
						index={index()}
						phase={phase()}
						zoomed={zoomed()}
						zoomAnimating={zoomAnimating()}
						pointerKind={gestures.pointerKind()}
						nativeImageDrag={gestures.nativeImageDrag()}
						slideStyle={transition.slideStyle}
						mediaStyle={zoomControls.mediaStyle}
						rememberSize={layout.rememberSize}
						bindStage={gestures.bindStage}
						onPointerDown={gestures.onPointerDown}
						onPointerMove={gestures.onPointerMove}
						onPointerUp={gestures.onPointerUp}
						onPointerCancel={gestures.onPointerCancel}
						onDragStart={gestures.onDragStart}
					/>
					<LightboxScrim opacity={chromeOpacity()} />
					<LightboxChrome
						author={props.author}
						timestamp={props.timestamp}
						now={props.now}
						locale={props.locale}
						onCopyImage={props.onCopyImage}
						onDownloadImage={props.onDownloadImage}
						onDownload={props.onDownload}
						onShare={props.onShare}
						shareUrl={props.shareUrl}
						index={index()}
						count={count()}
						item={item()}
						opacity={chromeOpacity()}
						copied={copied()}
						share={share}
						closeRef={(element) => {
							closeButton = element;
						}}
						onClose={requestClose}
					/>
					<Show when={desktop() && count() > 1}>
						<LightboxNav
							index={index()}
							count={count()}
							opacity={chromeOpacity()}
							go={go}
						/>
					</Show>
					<LightboxAltText
						alt={item()?.alt}
						opacity={chromeOpacity()}
						expanded={altExpanded()}
						setExpanded={setAltExpanded}
					/>
					<LightboxActionsDrawer
						open={actionsOpen() && hasImageActions()}
						onOpenChange={setActionsOpen}
						index={index()}
						onCopyImage={props.onCopyImage}
						onDownloadImage={props.onDownloadImage}
						onDownload={props.onDownload}
						video={isVideo(item())}
					/>
				</div>
			</Portal>
		</Show>
	);
};
