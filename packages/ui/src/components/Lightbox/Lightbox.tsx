import { AltArrowLeftIcon } from "@solar-icons/solid/bold/alt-arrow-left";
import { AltArrowRightIcon } from "@solar-icons/solid/bold/alt-arrow-right";
import { CloseIcon } from "@solar-icons/solid/bold/close";
import { CopyAddIcon } from "@solar-icons/solid/bold/copy-add";
import { GalleryDownloadIcon } from "@solar-icons/solid/bold/gallery-download";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import {
	batch,
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	on,
	onCleanup,
	Show,
	untrack,
} from "solid-js";
import { Portal } from "solid-js/web";
import { AnimatedDownloadIcon } from "../../icons/animated/navigation";
import { copyText } from "../../utils/clipboard";
import { cx } from "../../utils/cx";
import { blockTouchScroll, createLongPress } from "../../utils/gestures";
import {
	animateSpring,
	motionScale,
	prefersReducedMotion,
	type SpringConfig,
	type SpringHandle,
	springs,
	springTransition,
} from "../../utils/motion";
import { useSafeAreaInsets, useWindowChromeTop } from "../../utils/safe-area";
import { formatMessageTime, type TimeInput } from "../../utils/time";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import type { MediaItem } from "../Attachments/MediaGrid";
import { ImageContextMenu } from "../ContextMenu/MessageMenu";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { IconButton, iconButtonVariants } from "../IconButton/IconButton";
import { ListGroup } from "../List/List";
import { holdLightboxCover } from "../Media/media-cover";
import { Video } from "../Media/Video";
import { VideoPlayer } from "../Media/VideoPlayer";
import { VideoSource } from "../Media/VideoSource";
import { ActionRow } from "../MessageActions/MessageActionsDrawer";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";

export type LightboxAuthor = {
	name: string;
	avatarSrc?: string;
};

export type LightboxProps = {
	items: MediaItem[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	index?: number;
	defaultIndex?: number;
	onIndexChange?: (index: number) => void;
	getOriginElement?: (index: number) => HTMLElement | null | undefined;
	originRect?: DOMRect;
	author?: LightboxAuthor;
	timestamp?: TimeInput;
	now?: TimeInput;
	locale?: string;
	shareUrl?: string | ((index: number) => string);
	onShare?: (index: number) => void;
	onCopyImage?: (index: number) => void;
	onDownloadImage?: (index: number) => void;
	onDownload?: (index: number) => void;
	label?: string;
};

type Rect = { left: number; top: number; width: number; height: number };
type Phase = "closed" | "opening" | "open" | "closing";

type Gesture =
	| { kind: "idle" }
	| { kind: "pending"; x: number; y: number; at: number }
	| { kind: "swipe" }
	| { kind: "dismiss" }
	| { kind: "pan"; startX: number; startY: number; panX: number; panY: number }
	| {
			kind: "pinch";
			distance: number;
			scale: number;
			panX: number;
			panY: number;
			midX: number;
			midY: number;
	  };

export const LIGHTBOX_ZOOM = 2.5;
const MAX_ZOOM = 4;
const SLIDE_GAP = 24;
const AXIS_LOCK_PX = 8;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.6;
const SWIPE_VELOCITY = 0.45;
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 300;
const DOUBLE_TAP_MS = 280;
const CHROME_IDLE_MS = 2500;
const ASPECT_TOLERANCE = 0.01;
const COPIED_MS = 1500;
const ORIGIN_RADIUS = 12;

const flight: SpringConfig = { stiffness: 380, damping: 36 };
const settle: SpringConfig = springs.sheet;

type SpringChannel = "main" | "dismiss";

const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

const lerp = (from: number, to: number, t: number) => {
	return from + (to - from) * t;
};

const lerpRect = (from: Rect, to: Rect, t: number): Rect => {
	return {
		left: lerp(from.left, to.left, t),
		top: lerp(from.top, to.top, t),
		width: lerp(from.width, to.width, t),
		height: lerp(from.height, to.height, t),
	};
};

const toRect = (rect: DOMRect): Rect => {
	return {
		left: rect.left,
		top: rect.top,
		width: rect.width,
		height: rect.height,
	};
};

const isOnScreen = (rect: Rect, width: number, height: number) => {
	return (
		rect.width > 0 &&
		rect.height > 0 &&
		rect.left + rect.width > 0 &&
		rect.top + rect.height > 0 &&
		rect.left < width &&
		rect.top < height
	);
};

const kindNoun = (item: MediaItem | undefined) => {
	return item?.kind === "video"
		? "Video"
		: item?.kind === "gif"
			? "GIF"
			: "Image";
};

const matches = (query: string) => {
	return typeof window !== "undefined" && !!window.matchMedia?.(query).matches;
};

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
	const [phase, setPhase] = createSignal<Phase>("closed");

	const [internalIndex, setInternalIndex] = createSignal(
		props.index ?? props.defaultIndex ?? 0,
	);

	const [viewport, setViewport] = createSignal({
		width: typeof window === "undefined" ? 0 : window.innerWidth,
		height: typeof window === "undefined" ? 0 : window.innerHeight,
	});

	const [natural, setNatural] = createSignal<
		Record<number, { width: number; height: number }>
	>({});

	const [progress, setProgress] = createSignal(0);
	const [fade, setFade] = createSignal(1);
	const [origin, setOrigin] = createSignal<Rect | undefined>();
	const [swipeX, setSwipeX] = createSignal(0);
	const [dismissY, setDismissY] = createSignal(0);
	const [zoom, setZoom] = createSignal(1);
	const [pan, setPan] = createSignal({ x: 0, y: 0 });
	const [zoomAnimating, setZoomAnimating] = createSignal(false);
	const [chrome, setChrome] = createSignal(true);
	const [copied, setCopied] = createSignal(false);
	const [altExpanded, setAltExpanded] = createSignal(false);

	const [desktop, setDesktop] = createSignal(
		matches("(hover: hover) and (pointer: fine)"),
	);

	let root: HTMLDivElement | undefined;
	let stage: HTMLDivElement | undefined;
	let pressStart: { x: number; y: number } | undefined;
	let lastMouseToggle = 0;
	let closeButton: HTMLButtonElement | undefined;
	let returnFocus: HTMLElement | null = null;
	const activeSprings = new Map<SpringChannel, SpringHandle>();
	let chromeTimer: ReturnType<typeof setTimeout> | undefined;
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;
	let tapTimer: ReturnType<typeof setTimeout> | undefined;
	let lastTap: { x: number; y: number; at: number } | undefined;
	let gesture: Gesture = { kind: "idle" };
	const pointers = new Map<number, { x: number; y: number }>();
	let samples: { x: number; y: number; at: number }[] = [];
	let previousOverflow = "";

	const index = () => {
		return clamp(internalIndex(), 0, props.items.length - 1);
	};

	const item = () => {
		return props.items[index()];
	};

	const [mediaMenuTarget, setMediaMenuTarget] = createSignal(false);
	const [pointerKind, setPointerKind] = createSignal("mouse");
	const [actionsOpen, setActionsOpen] = createSignal(false);
	let multiTouch = false;

	const count = () => {
		return props.items.length;
	};

	const mounted = () => {
		return phase() !== "closed";
	};

	const zoomed = () => {
		return zoom() > 1.01;
	};

	const isVideo = (target?: MediaItem) => {
		return target?.kind === "video";
	};

	const hasImageActions = () => {
		return !isVideo(item()) && !!(props.onCopyImage || props.onDownloadImage);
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

	const chromeTop = useWindowChromeTop();
	const insets = useSafeAreaInsets();

	const overlayTop = () => {
		return Math.max(chromeTop(), insets().top);
	};

	const padding = () => {
		return desktop()
			? { x: 72, top: 64 + overlayTop(), bottom: 64 }
			: { x: 0, top: 56 + overlayTop(), bottom: 56 };
	};

	const sizeOf = (target: number) => {
		const known = natural()[target];

		if (known) return known;

		const entry = props.items[target];

		if (entry?.width && entry.height) {
			return { width: entry.width, height: entry.height };
		}

		return { width: 4, height: 3 };
	};

	const fittedRect = (target: number): Rect => {
		const { width: vw, height: vh } = viewport();
		const pad = padding();
		const size = sizeOf(target);
		const availableWidth = Math.max(1, vw - pad.x * 2);
		const availableHeight = Math.max(1, vh - pad.top - pad.bottom);

		const scale = Math.min(
			availableWidth / size.width,
			availableHeight / size.height,
			desktop() ? 1 : Number.POSITIVE_INFINITY,
		);

		const width = size.width * scale;
		const height = size.height * scale;

		return {
			left: (vw - width) / 2,
			top: pad.top + (availableHeight - height) / 2,
			width,
			height,
		};
	};

	const originFor = (target: number): Rect | undefined => {
		const element = props.getOriginElement?.(target);

		if (element) return toRect(element.getBoundingClientRect());

		if (target === untrack(index) && props.originRect) {
			return toRect(props.originRect);
		}

		return undefined;
	};

	const currentRect = createMemo((): Rect => {
		const target = fittedRect(index());
		const from = origin();

		if (!from || phase() === "open") return target;

		return lerpRect(from, target, progress());
	});

	const radius = () => {
		if (!origin() || phase() === "open") return 0;

		return ORIGIN_RADIUS * (1 - progress());
	};

	const dismissRatio = () => {
		return Math.min(1, Math.abs(dismissY()) / (viewport().height * 0.45));
	};

	const backdropOpacity = () => {
		const base = origin() ? progress() : fade();

		return clamp(base, 0, 1) * (1 - dismissRatio() * 0.85);
	};

	const chromeOpacity = () => {
		return phase() === "open" && chrome() && dismissRatio() < 0.05 ? 1 : 0;
	};

	const stopSpring = () => {
		for (const handle of activeSprings.values()) handle.stop();

		activeSprings.clear();
	};

	const runSpring = (
		from: number,
		to: number,
		config: SpringConfig,
		onUpdate: (value: number) => void,
		velocity = 0,
		channel: SpringChannel = "main",
	) => {
		activeSprings.get(channel)?.stop();

		const handle = animateSpring({ from, to, config, onUpdate, velocity });

		activeSprings.set(channel, handle);

		void handle.finished.then(() => {
			if (activeSprings.get(channel) === handle) activeSprings.delete(channel);
		});

		return handle.finished;
	};

	const lockScroll = () => {
		previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = "hidden";
	};

	const unlockScroll = () => {
		document.documentElement.style.overflow = previousOverflow;
	};

	const onResize = () => {
		setViewport({ width: window.innerWidth, height: window.innerHeight });
		setDesktop(matches("(hover: hover) and (pointer: fine)"));
	};

	const restoreFocus = () => {
		const tile = props.getOriginElement?.(index());

		const target =
			tile?.querySelector<HTMLElement>("button, a, [tabindex]") ??
			tile ??
			returnFocus;

		target?.focus({ preventScroll: true });
	};

	const finishClose = () => {
		stopSpring();

		batch(() => {
			setPhase("closed");
			setActionsOpen(false);
			setOrigin(undefined);
			setSwipeX(0);
			setDismissY(0);
			setZoom(1);
			setPan({ x: 0, y: 0 });
			setChrome(true);
		});

		unlockScroll();
		window.removeEventListener("resize", onResize);
		restoreFocus();
	};

	const openViewer = () => {
		returnFocus = document.activeElement as HTMLElement | null;
		onResize();
		lockScroll();
		window.addEventListener("resize", onResize);

		const from = originFor(index());
		const reduced = prefersReducedMotion();

		const flies =
			!!from &&
			!reduced &&
			isOnScreen(from, viewport().width, viewport().height);

		batch(() => {
			setOrigin(flies ? from : undefined);
			setProgress(flies ? 0 : 1);
			setFade(flies ? 1 : 0);
			setChrome(true);
			setPhase("opening");
		});

		queueMicrotask(() => closeButton?.focus({ preventScroll: true }));

		const done = flies
			? runSpring(0, 1, flight, setProgress)
			: runSpring(0, 1, springs.overlayIn, setFade);

		void done.then(() => {
			if (phase() !== "opening") return;

			batch(() => {
				setOrigin(undefined);
				setProgress(1);
				setFade(1);
				setPhase("open");
			});

			scheduleChromeHide();
		});
	};

	const closeViewer = () => {
		if (phase() === "closed" || phase() === "closing") return;

		const reduced = prefersReducedMotion();
		const to = zoomed() || reduced ? undefined : originFor(index());

		const start: Rect = {
			...currentRect(),
			top: currentRect().top + dismissY(),
		};

		const flies = !!to && isOnScreen(to, viewport().width, viewport().height);

		batch(() => {
			setPhase("closing");
			setSwipeX(0);
			setZoom(1);
			setPan({ x: 0, y: 0 });
		});

		if (flies && to) {
			batch(() => {
				setDismissY(0);
				setOrigin(to);
				setProgress(1);
			});

			const lift = start.top - fittedRect(index()).top;
			const startProgress = 1;

			void runSpring(startProgress, 0, flight, (value) => {
				batch(() => {
					setProgress(value);
					setDismissY(lift * value);
				});
			}).then(finishClose);

			return;
		}

		const fromFade = fade() * (1 - dismissRatio());

		void runSpring(fromFade, 0, springs.overlayIn, setFade).then(finishClose);
	};

	createEffect(
		on(
			() => props.open,
			(isOpen) => {
				if (isOpen && (phase() === "closed" || phase() === "closing")) {
					if (phase() === "closing") finishClose();

					openViewer();
				} else if (!isOpen && mounted()) {
					closeViewer();
				}
			},
		),
	);

	const requestClose = () => {
		return props.onOpenChange(false);
	};

	onCleanup(() => {
		stopSpring();
		clearTimeout(chromeTimer);
		clearTimeout(copiedTimer);
		clearTimeout(tapTimer);

		if (mounted()) {
			unlockScroll();
			window.removeEventListener("resize", onResize);
		}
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

	const scheduleChromeHide = () => {
		clearTimeout(chromeTimer);

		if (!desktop()) return;

		chromeTimer = setTimeout(() => {
			if (root?.querySelector("[data-lightbox-chrome]:focus-within")) return;

			setChrome(false);
		}, CHROME_IDLE_MS * motionScale());
	};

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

		activeSprings.get("main")?.stop();
		activeSprings.delete("main");

		batch(() => {
			setIndex(next);
			setSwipeX(carried);
		});

		if (!reduced) void runSpring(carried, 0, settle, setSwipeX, velocity);
	};

	const panBounds = (scale: number) => {
		const rect = fittedRect(index());
		const { width, height } = viewport();

		return {
			x: Math.max(0, (rect.width * scale - width) / 2),
			y: Math.max(0, (rect.height * scale - height) / 2),
		};
	};

	const clampPan = (next: { x: number; y: number }, scale: number) => {
		const bounds = panBounds(scale);

		return {
			x: clamp(next.x, -bounds.x, bounds.x),
			y: clamp(next.y, -bounds.y, bounds.y),
		};
	};

	const centerOffset = (clientX: number, clientY: number) => {
		const rect = fittedRect(index());

		return {
			x: clientX - (rect.left + rect.width / 2),
			y: clientY - (rect.top + rect.height / 2),
		};
	};

	const toggleZoom = (clientX: number, clientY: number) => {
		if (isVideo(item())) return;

		setZoomAnimating(!prefersReducedMotion());

		if (zoomed()) {
			batch(() => {
				setZoom(1);
				setPan({ x: 0, y: 0 });
			});

			return;
		}

		const point = centerOffset(clientX, clientY);

		batch(() => {
			setZoom(LIGHTBOX_ZOOM);

			setPan(
				clampPan(
					{
						x: point.x * (1 - LIGHTBOX_ZOOM),
						y: point.y * (1 - LIGHTBOX_ZOOM),
					},
					LIGHTBOX_ZOOM,
				),
			);
		});
	};

	const velocity = () => {
		if (samples.length < 2) return { x: 0, y: 0 };

		const first = samples[0] as { x: number; y: number; at: number };

		const last = samples[samples.length - 1] as {
			x: number;
			y: number;
			at: number;
		};

		const elapsed = Math.max(1, last.at - first.at);

		return { x: (last.x - first.x) / elapsed, y: (last.y - first.y) / elapsed };
	};

	const track = (x: number, y: number) => {
		const at = performance.now();

		samples.push({ x, y, at });
		samples = samples.filter((sample) => at - sample.at < 100);
	};

	const pinchState = () => {
		const [a, b] = [...pointers.values()] as [
			{ x: number; y: number },
			{ x: number; y: number },
		];

		return {
			distance: Math.hypot(a.x - b.x, a.y - b.y),
			midX: (a.x + b.x) / 2,
			midY: (a.y + b.y) / 2,
		};
	};

	const onPointerDown = (event: PointerEvent) => {
		if (phase() !== "open") return;
		if (event.pointerType === "mouse" && event.button !== 0) return;

		if (
			(event.target as Element).closest(
				"[data-video-controls], [data-lightbox-chrome]",
			)
		) {
			return;
		}

		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

		if (pointers.size > 1) multiTouch = true;

		pressStart =
			pointers.size === 1 ? { x: event.clientX, y: event.clientY } : undefined;

		stopSpring();
		setZoomAnimating(false);

		if (pointers.size === 2 && !isVideo(item())) {
			for (const id of pointers.keys()) capture(id);

			const state = pinchState();
			const point = centerOffset(state.midX, state.midY);

			gesture = {
				kind: "pinch",
				distance: state.distance,
				scale: zoom(),
				panX: pan().x,
				panY: pan().y,
				midX: point.x,
				midY: point.y,
			};

			return;
		}

		if (pointers.size > 1) return;

		samples = [];
		track(event.clientX, event.clientY);

		gesture = zoomed()
			? {
					kind: "pan",
					startX: event.clientX,
					startY: event.clientY,
					panX: pan().x,
					panY: pan().y,
				}
			: {
					kind: "pending",
					x: event.clientX,
					y: event.clientY,
					at: performance.now(),
				};
	};

	const pendingStart = { x: 0, y: 0 };

	const capture = (pointerId: number) => {
		try {
			if (!stage?.hasPointerCapture(pointerId)) {
				stage?.setPointerCapture(pointerId);
			}
		} catch {}
	};

	const mediaHit = (clientX: number, clientY: number) => {
		const rect = fittedRect(index());
		const scale = zoom();
		const centerX = rect.left + rect.width / 2 + pan().x;
		const centerY = rect.top + rect.height / 2 + pan().y;

		return (
			Math.abs(clientX - centerX) <= (rect.width * scale) / 2 &&
			Math.abs(clientY - centerY) <= (rect.height * scale) / 2
		);
	};

	const mouseClick = (event: PointerEvent) => {
		const target = event.target as Element;

		if (target.closest("[data-lightbox-chrome], [data-video-player]")) return;

		const now = performance.now();

		if (now - lastMouseToggle < DOUBLE_TAP_MS * motionScale()) return;

		if (!isVideo(item()) && mediaHit(event.clientX, event.clientY)) {
			lastMouseToggle = now;
			toggleZoom(event.clientX, event.clientY);

			return;
		}

		requestClose();
	};

	const onPointerMove = (event: PointerEvent) => {
		if (!pointers.has(event.pointerId)) return;

		pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
		track(event.clientX, event.clientY);

		const current = gesture;

		if (current.kind === "pinch" && pointers.size >= 2) {
			const state = pinchState();

			const scale = clamp(
				(current.scale * state.distance) / Math.max(1, current.distance),
				1,
				MAX_ZOOM,
			);

			const ratio = scale / current.scale;
			const point = centerOffset(state.midX, state.midY);

			batch(() => {
				setZoom(scale);

				setPan(
					clampPan(
						{
							x: point.x - (current.midX - current.panX) * ratio,
							y: point.y - (current.midY - current.panY) * ratio,
						},
						scale,
					),
				);
			});

			return;
		}

		if (current.kind === "pan") {
			capture(event.pointerId);

			setPan(
				clampPan(
					{
						x: current.panX + event.clientX - current.startX,
						y: current.panY + event.clientY - current.startY,
					},
					zoom(),
				),
			);

			return;
		}

		if (current.kind === "pending") {
			if (event.pointerType === "mouse") return;

			const dx = event.clientX - current.x;
			const dy = event.clientY - current.y;

			if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return;

			pendingStart.x = current.x;
			pendingStart.y = current.y;

			gesture =
				Math.abs(dx) > Math.abs(dy) ? { kind: "swipe" } : { kind: "dismiss" };

			capture(event.pointerId);
			clearTimeout(tapTimer);
			lastTap = undefined;
		}

		if (gesture.kind === "swipe") {
			const raw = event.clientX - pendingStart.x;

			const atEdge =
				(raw > 0 && index() === 0) || (raw < 0 && index() === count() - 1);

			setSwipeX(atEdge ? raw * 0.3 : raw);

			return;
		}

		if (gesture.kind === "dismiss") {
			setDismissY(event.clientY - pendingStart.y);
		}
	};

	const handleTap = (event: PointerEvent) => {
		const now = performance.now();
		const target = event.target as Element;

		if (target.closest("[data-video-player]")) return;

		const onMedia = !!target.closest("[data-lightbox-media]");

		if (
			lastTap &&
			now - lastTap.at < DOUBLE_TAP_MS * motionScale() &&
			Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <
				TAP_SLOP_PX * 4
		) {
			clearTimeout(tapTimer);
			lastTap = undefined;
			toggleZoom(event.clientX, event.clientY);

			return;
		}

		lastTap = { x: event.clientX, y: event.clientY, at: now };
		clearTimeout(tapTimer);

		tapTimer = setTimeout(() => {
			lastTap = undefined;

			if (desktop() && !onMedia && !zoomed()) {
				requestClose();

				return;
			}

			setChrome((visible) => !visible);
		}, DOUBLE_TAP_MS * motionScale());
	};

	const onPointerUp = (event: PointerEvent) => {
		if (!pointers.has(event.pointerId)) return;

		pointers.delete(event.pointerId);

		const current = gesture;

		if (current.kind === "pinch") {
			if (pointers.size === 1) {
				const [remaining] = [...pointers.values()] as [
					{ x: number; y: number },
				];

				gesture = {
					kind: "pan",
					startX: remaining.x,
					startY: remaining.y,
					panX: pan().x,
					panY: pan().y,
				};

				return;
			}

			gesture = { kind: "idle" };

			if (zoom() < 1.05) {
				setZoomAnimating(!prefersReducedMotion());

				batch(() => {
					setZoom(1);
					setPan({ x: 0, y: 0 });
				});
			}

			return;
		}

		if (pointers.size > 0) return;

		gesture = { kind: "idle" };

		const speed = velocity();
		const start = pressStart;

		pressStart = undefined;

		const still =
			!!start &&
			Math.hypot(event.clientX - start.x, event.clientY - start.y) <
				TAP_SLOP_PX;

		if (
			event.pointerType === "mouse" &&
			still &&
			(current.kind === "pending" || current.kind === "pan")
		) {
			mouseClick(event);

			return;
		}

		if (current.kind === "pending") {
			const elapsed = performance.now() - current.at;

			if (
				elapsed < TAP_MAX_MS * motionScale() &&
				event.pointerType !== "mouse"
			) {
				handleTap(event);
			}

			return;
		}

		if (current.kind === "swipe") {
			const distance = viewport().width * 0.25;
			const dx = swipeX();

			const direction =
				dx < -distance || speed.x < -SWIPE_VELOCITY
					? 1
					: dx > distance || speed.x > SWIPE_VELOCITY
						? -1
						: 0;

			const target = index() + direction;

			if (direction !== 0 && target >= 0 && target < count()) {
				go(direction as -1 | 1, speed.x * 1000);

				return;
			}

			void runSpring(dx, 0, settle, setSwipeX, speed.x * 1000);

			return;
		}

		if (current.kind === "dismiss") {
			const dy = dismissY();

			if (
				Math.abs(dy) > DISMISS_DISTANCE ||
				Math.abs(speed.y) > DISMISS_VELOCITY
			) {
				requestClose();

				return;
			}

			void runSpring(dy, 0, settle, setDismissY, speed.y * 1000, "dismiss");
		}
	};

	const longPressReady = () => {
		return (
			phase() === "open" &&
			pointers.size === 1 &&
			!multiTouch &&
			(gesture.kind === "pending" || gesture.kind === "pan")
		);
	};

	const openImageActions = () => {
		if (!longPressReady() || !hasImageActions()) return;

		gesture = { kind: "idle" };
		clearTimeout(tapTimer);
		lastTap = undefined;
		setActionsOpen(true);
	};

	const runImageAction = (handler?: (index: number) => void) => {
		return () => {
			const target = index();

			setActionsOpen(false);
			handler?.(target);
		};
	};

	const bindStage = (element: HTMLDivElement) => {
		stage = element;

		createLongPress(element, {
			moveCancel: TAP_SLOP_PX,
			enabled: () => phase() === "open" && pointerKind() !== "mouse",
			shouldStart: (event) =>
				hasImageActions() &&
				!!(event.target as Element | null)?.closest(
					'[data-lightbox-slide="0"] [data-lightbox-media]',
				),
			onLongPress: openImageActions,
		});

		onCleanup(
			blockTouchScroll(
				element,
				() => gesture.kind !== "idle" && gesture.kind !== "pending",
			),
		);
	};

	const bindRoot = (element: HTMLDivElement) => {
		root = element;

		const trackPointer = (event: PointerEvent) => {
			setPointerKind(event.pointerType || "mouse");

			if (pointers.size === 0) multiTouch = false;
		};

		element.addEventListener("pointerdown", trackPointer, {
			capture: true,
			passive: true,
		});

		onCleanup(() =>
			element.removeEventListener("pointerdown", trackPointer, {
				capture: true,
			}),
		);
	};

	const onPointerCancel = (event: PointerEvent) => {
		pointers.delete(event.pointerId);

		if (pointers.size > 0) return;

		gesture = { kind: "idle" };
		void runSpring(swipeX(), 0, settle, setSwipeX);
		void runSpring(dismissY(), 0, settle, setDismissY, 0, "dismiss");
	};

	const nativeImageDrag = () => {
		return pointerKind() === "mouse" && !zoomed();
	};

	const onDragStart = (event: DragEvent) => {
		const target = event.target as Element | null;
		const media = target?.closest('[data-lightbox-slide="0"] img');

		if (!nativeImageDrag() || !media || isVideo(item())) {
			event.preventDefault();

			return;
		}

		pointers.clear();
		gesture = { kind: "idle" };
		pressStart = undefined;
		samples = [];
	};

	const focusables = () => {
		return [
			...(root?.querySelectorAll<HTMLElement>(
				"a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])",
			) ?? []),
		].filter(
			(element) =>
				element.offsetParent !== null || element === document.activeElement,
		);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (!root?.contains(event.target as Node)) return;

		if (event.key === "Escape") {
			event.preventDefault();
			requestClose();

			return;
		}

		if (event.key === "ArrowRight") {
			event.preventDefault();
			go(1);

			return;
		}

		if (event.key === "ArrowLeft") {
			event.preventDefault();
			go(-1);

			return;
		}

		if (event.key === "Tab") {
			setChrome(true);
			scheduleChromeHide();

			const list = focusables();

			if (list.length === 0) {
				event.preventDefault();

				return;
			}

			const first = list[0] as HTMLElement;
			const last = list[list.length - 1] as HTMLElement;

			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		}
	};

	const shareTarget = () => {
		const url = props.shareUrl;

		if (!url) return undefined;

		return typeof url === "function" ? url(index()) : url;
	};

	const share = async (event: MouseEvent) => {
		if (props.onShare) {
			props.onShare(index());

			return;
		}

		const url = shareTarget();

		if (!url) return;
		if (!(await copyText(url, event.currentTarget as HTMLElement))) return;

		clearTimeout(copiedTimer);
		setCopied(true);
		copiedTimer = setTimeout(() => setCopied(false), COPIED_MS);
	};

	const dialogLabel = () => {
		if (props.label) return props.label;

		const noun = kindNoun(item());
		const position = count() > 1 ? ` ${index() + 1} of ${count()}` : "";
		const from = props.author ? ` from ${props.author.name}` : "";

		return `${noun}${position}${from}`;
	};

	const slideStyle = (offset: number): JSX.CSSProperties => {
		if (offset === 0) {
			const rect = currentRect();
			const scale = 1 - dismissRatio() * 0.25;
			const fadeScale = origin() ? 1 : 0.94 + 0.06 * fade();

			return {
				left: `${rect.left}px`,
				top: `${rect.top}px`,
				width: `${rect.width}px`,
				height: `${rect.height}px`,
				"border-radius": `${radius()}px`,
				opacity: origin() ? 1 : fade(),
				transform: `translate3d(${swipeX()}px, ${dismissY()}px, 0) scale(${scale * fadeScale})`,
			};
		}

		const rect = fittedRect(index() + offset);
		const shift = offset * (viewport().width + SLIDE_GAP) + swipeX();

		return {
			left: `${rect.left}px`,
			top: `${rect.top}px`,
			width: `${rect.width}px`,
			height: `${rect.height}px`,
			transform: `translate3d(${shift}px, 0, 0)`,
		};
	};

	const mediaStyle = (offset: number): JSX.CSSProperties | undefined => {
		if (offset !== 0) return undefined;

		return {
			transform: `translate3d(${pan().x}px, ${pan().y}px, 0) scale(${zoom()})`,
			transition: zoomAnimating()
				? springTransition("transform", springs.overlayIn)
				: "none",
		};
	};

	const rememberSize = (
		target: number,
		element: HTMLImageElement | HTMLVideoElement,
	) => {
		if (element instanceof HTMLVideoElement && element.error) return;

		const width =
			element instanceof HTMLImageElement
				? element.naturalWidth
				: element.videoWidth;

		const height =
			element instanceof HTMLImageElement
				? element.naturalHeight
				: element.videoHeight;

		if (!width || !height) return;

		const entry = props.items[target];

		if (
			entry?.width &&
			entry.height &&
			Math.abs(entry.width / entry.height - width / height) <=
				(width / height) * ASPECT_TOLERANCE
		) {
			return;
		}

		setNatural((previous) => ({ ...previous, [target]: { width, height } }));
	};

	const slides = () => {
		return phase() === "open"
			? [-1, 0, 1].filter((offset) => props.items[index() + offset])
			: [0];
	};

	const chromeButton = cx(
		iconButtonVariants({ variant: "ghost", size: "lg" }),
		"border-transparent text-white not-aria-disabled:hover:bg-white/10 hover:bg-white/10 data-pressed:bg-white/15",
	);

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
						style={{ opacity: backdropOpacity() }}
					/>
					<ImageContextMenu
						contentClass="z-[80]"
						disabled={
							!mediaMenuTarget() || isVideo(item()) || pointerKind() !== "mouse"
						}
						onCopy={
							props.onCopyImage ? () => props.onCopyImage?.(index()) : undefined
						}
						onDownload={
							props.onDownloadImage
								? () => props.onDownloadImage?.(index())
								: undefined
						}
					>
						<div
							ref={bindStage}
							data-lightbox-stage=""
							onContextMenu={(event) => {
								const target = event.target as Element | null;

								setMediaMenuTarget(!!target?.closest("[data-lightbox-media]"));
							}}
							class="absolute inset-0 isolate touch-none [clip-path:inset(var(--window-chrome-top,0px)_0_0_0)]"
							onPointerDown={onPointerDown}
							onPointerMove={onPointerMove}
							onPointerUp={onPointerUp}
							onPointerCancel={onPointerCancel}
							onDragStart={onDragStart}
						>
							<For each={slides()}>
								{(offset) => {
									const target = () => {
										return index() + offset;
									};

									const entry = () => {
										return props.items[target()];
									};

									return (
										<div
											data-lightbox-slide={offset}
											class={cx(
												"absolute will-change-transform",
												offset === 0 && (zoomed() || zoomAnimating())
													? "z-10 overflow-visible"
													: "overflow-hidden",
											)}
											style={slideStyle(offset)}
										>
											<Show
												when={isVideo(entry())}
												fallback={
													<AnimatedImage
														data-lightbox-media=""
														animated={
															entry()?.kind === "gif" ? true : undefined
														}
														play={offset === 0}
														playOnDemand="none"
														src={entry()?.src}
														alt={entry()?.alt ?? ""}
														draggable={offset === 0 && nativeImageDrag()}
														onLoad={(event) =>
															rememberSize(target(), event.currentTarget)
														}
														class={cx(
															"block size-full object-cover",
															zoomed() && offset === 0
																? "cursor-zoom-out"
																: "cursor-zoom-in",
														)}
														style={mediaStyle(offset)}
													/>
												}
											>
												<Show
													when={offset === 0}
													fallback={
														<Show
															when={entry()?.poster}
															fallback={
																<Video
																	data-lightbox-media=""
																	aria-label={
																		entry()?.alt ?? entry()?.name ?? "Video"
																	}
																	tabindex={-1}
																	muted
																	playsinline
																	preload="metadata"
																	class="block size-full bg-black object-contain"
																>
																	<VideoSource
																		src={entry()?.src ?? ""}
																		mimeType={entry()?.mimeType}
																	/>
																</Video>
															}
														>
															{(poster) => (
																<img
																	data-lightbox-media=""
																	src={poster()}
																	alt=""
																	draggable={false}
																	class="block size-full bg-black object-contain"
																/>
															)}
														</Show>
													}
												>
													<VideoPlayer
														src={entry()?.src ?? ""}
														mimeType={entry()?.mimeType}
														poster={entry()?.poster}
														label={entry()?.alt ?? entry()?.name ?? "Video"}
														handoff="viewer"
														interactive={phase() === "open"}
														onReady={(video) => rememberSize(target(), video)}
														class="size-full"
													/>
												</Show>
											</Show>
										</div>
									);
								}}
							</For>
						</div>
					</ImageContextMenu>
					<div
						aria-hidden="true"
						data-lightbox-scrim="top"
						class="pointer-events-none absolute inset-x-0 top-0 h-[calc(var(--overlay-top,0px)+112px)] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.6),rgb(0_0_0/0.3)_55%,rgb(0_0_0/0))]"
						style={{
							opacity: chromeOpacity(),
							transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
						}}
					/>
					<Show when={item()?.alt}>
						<div
							aria-hidden="true"
							data-lightbox-scrim="bottom"
							class="pointer-events-none absolute inset-x-0 bottom-0 h-[calc(var(--safe-area-bottom,0px)+160px)] bg-[linear-gradient(to_top,rgb(0_0_0/0.65),rgb(0_0_0/0.3)_55%,rgb(0_0_0/0))]"
							style={{
								opacity: chromeOpacity(),
								transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
							}}
						/>
					</Show>
					<div
						data-lightbox-chrome=""
						class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 px-safe-offset-3 pt-overlay-offset-2 pb-6"
						style={{
							opacity: chromeOpacity(),
							transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
						}}
					>
						<div class="pointer-events-auto flex min-w-0 flex-col justify-center gap-0.5 py-1.5">
							<Show when={props.author}>
								{(author) => (
									<span class="truncate text-sm font-semibold">
										{author().name}
									</span>
								)}
							</Show>
							<Show when={props.timestamp !== undefined}>
								<span class="truncate text-xs text-white/70">
									{formatMessageTime(
										props.timestamp as TimeInput,
										props.now,
										props.locale,
									)}
								</span>
							</Show>
						</div>
						<Show when={count() > 1}>
							<span
								data-lightbox-counter=""
								class="pointer-events-auto absolute top-[calc(var(--overlay-top,0px)+14px)] left-1/2 -translate-x-1/2 rounded-control-xs bg-black/40 px-2 py-0.5 text-sm font-semibold tabular-nums"
							>
								{index() + 1} / {count()}
							</span>
						</Show>
						<div class="pointer-events-auto flex shrink-0 items-center gap-1">
							<Show when={props.onCopyImage && !isVideo(item())}>
								<Tooltip placement="bottom">
									<TooltipTrigger
										as="button"
										type="button"
										data-lightbox-copy-image=""
										aria-label="Copy image"
										class={chromeButton}
										onClick={() => props.onCopyImage?.(index())}
									>
										<CopyAddIcon />
									</TooltipTrigger>
									<TooltipContent>Copy image</TooltipContent>
								</Tooltip>
							</Show>
							<Show when={props.onDownloadImage && !isVideo(item())}>
								<Tooltip placement="bottom">
									<TooltipTrigger
										as="button"
										type="button"
										data-lightbox-download-image=""
										aria-label="Download image"
										class={chromeButton}
										onClick={() => props.onDownloadImage?.(index())}
									>
										<GalleryDownloadIcon />
									</TooltipTrigger>
									<TooltipContent>Download image</TooltipContent>
								</Tooltip>
							</Show>
							<Show
								when={
									!(props.onDownloadImage && !isVideo(item())) &&
									(props.onDownload || item()?.downloadHref)
								}
							>
								<Tooltip placement="bottom">
									<Show
										when={props.onDownload}
										fallback={
											<TooltipTrigger
												as="a"
												href={item()?.downloadHref}
												download={item()?.name ?? ""}
												data-icon-host=""
												data-lightbox-download=""
												aria-label="Download"
												class={chromeButton}
											>
												<AnimatedDownloadIcon />
											</TooltipTrigger>
										}
									>
										{(download) => (
											<TooltipTrigger
												as="button"
												type="button"
												data-icon-host=""
												data-lightbox-download=""
												aria-label="Download"
												class={chromeButton}
												onClick={() => download()(index())}
											>
												<AnimatedDownloadIcon />
											</TooltipTrigger>
										)}
									</Show>
									<TooltipContent>Download</TooltipContent>
								</Tooltip>
							</Show>
							<Show when={props.onShare || props.shareUrl}>
								<Tooltip placement="bottom">
									<TooltipTrigger
										as="button"
										type="button"
										aria-label={copied() ? "Link copied" : "Copy link"}
										class={chromeButton}
										onClick={(event) => void share(event)}
									>
										<LinkIcon />
									</TooltipTrigger>
									<TooltipContent>Copy link</TooltipContent>
								</Tooltip>
								<span
									role="status"
									class={cx(
										"text-xs font-semibold transition-opacity",
										copied() ? "opacity-100" : "w-0 overflow-hidden opacity-0",
									)}
								>
									{copied() ? "Copied" : ""}
								</span>
							</Show>
							<Tooltip placement="bottom">
								<TooltipTrigger
									as="button"
									ref={closeButton}
									type="button"
									aria-label="Close"
									class={chromeButton}
									onClick={requestClose}
								>
									<CloseIcon />
								</TooltipTrigger>
								<TooltipContent>Close</TooltipContent>
							</Tooltip>
						</div>
					</div>
					<Show when={desktop() && count() > 1}>
						<div
							data-lightbox-chrome=""
							class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-safe-offset-4"
							style={{ opacity: chromeOpacity() }}
						>
							<IconButton
								label="Previous"
								variant="ghost"
								size="xl"
								icon={<AltArrowLeftIcon />}
								disabled={index() === 0}
								class="pointer-events-auto border-transparent bg-black/40 text-white not-aria-disabled:hover:bg-white/15"
								onClick={() => go(-1)}
							/>
						</div>
						<div
							data-lightbox-chrome=""
							class="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-safe-offset-4"
							style={{ opacity: chromeOpacity() }}
						>
							<IconButton
								label="Next"
								variant="ghost"
								size="xl"
								icon={<AltArrowRightIcon />}
								disabled={index() === count() - 1}
								class="pointer-events-auto border-transparent bg-black/40 text-white not-aria-disabled:hover:bg-white/15"
								onClick={() => go(1)}
							/>
						</div>
					</Show>
					<Show when={item()?.alt}>
						{(alt) => (
							<div
								data-lightbox-chrome=""
								class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-safe-offset-4 pt-10 pb-safe-offset-4"
								style={{
									opacity: chromeOpacity(),
									transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
								}}
							>
								<div class="pointer-events-auto flex max-w-[640px] flex-col items-start gap-1">
									<p
										data-lightbox-alt=""
										class={cx(
											"m-0 text-sm text-pretty text-white/90",
											!altExpanded() && "line-clamp-2",
										)}
									>
										<span class="mr-1.5 rounded-badge bg-white/15 px-1 text-xs font-bold">
											ALT
										</span>
										{alt()}
									</p>
									<Show when={alt().length > 120}>
										<button
											type="button"
											class="cursor-pointer rounded-control-xs border-0 bg-transparent p-0 text-xs font-semibold text-white/70 hover:text-white"
											aria-expanded={altExpanded()}
											onClick={() => setAltExpanded((value) => !value)}
										>
											{altExpanded() ? "Show less" : "Show more"}
										</button>
									</Show>
								</div>
							</div>
						)}
					</Show>
					<Drawer
						open={actionsOpen() && hasImageActions()}
						onOpenChange={setActionsOpen}
						initialFocus="content"
					>
						<DrawerContent
							aria-label="Image actions"
							class="z-[80]"
							overlayClass="z-[80]"
						>
							<ListGroup>
								<Show when={props.onCopyImage}>
									<ActionRow
										icon={<CopyAddIcon />}
										label="Copy image"
										onClick={runImageAction(props.onCopyImage)}
									/>
								</Show>
								<Show when={props.onDownloadImage}>
									<ActionRow
										icon={<GalleryDownloadIcon />}
										label="Download image"
										onClick={runImageAction(props.onDownloadImage)}
									/>
								</Show>
							</ListGroup>
						</DrawerContent>
					</Drawer>
				</div>
			</Portal>
		</Show>
	);
};
