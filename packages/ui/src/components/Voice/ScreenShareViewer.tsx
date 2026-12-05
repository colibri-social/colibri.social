import { CloseIcon } from "@solar-icons/solid/bold/close";
import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { Portal } from "solid-js/web";
import { cx } from "../../utils/cx";
import { createDoubleTap } from "../../utils/gestures/double-tap";
import {
	prefersReducedMotion,
	springs,
	springTransition,
} from "../../utils/motion";
import { iconButtonVariants } from "../IconButton/IconButton";
import {
	clampViewerPan,
	IDENTITY_TRANSFORM,
	type PinchFrame,
	pinchFrame,
	pinchTransform,
	toggleViewerZoom,
	type ViewerPoint,
	type ViewerTransform,
} from "./screen-share-viewer-zoom";
import { VideoSurface } from "./shared";

export type ScreenShareViewerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	stream?: MediaStream;
	name: string;
};

type Gesture =
	| { kind: "pinch"; start: ViewerTransform; from: PinchFrame }
	| { kind: "pan"; start: ViewerTransform; origin: ViewerPoint };

const SNAP_BACK_ZOOM = 1.02;
const TAP_SLOP = 10;
const TAP_MAX_MS = 350;
const SINGLE_TAP_DELAY_MS = 300;

const closeButton = cx(
	iconButtonVariants({ variant: "ghost", size: "lg" }),
	"border-transparent bg-black/40 text-white hover:bg-white/10 data-pressed:bg-white/15",
);

export const ScreenShareViewer = (props: ScreenShareViewerProps) => {
	const [transform, setTransform] = createSignal(IDENTITY_TRANSFORM);
	const [animating, setAnimating] = createSignal(false);
	const [chrome, setChrome] = createSignal(true);
	const pointers = new Map<number, ViewerPoint>();
	let gesture: Gesture | undefined;
	let tap: { point: ViewerPoint; at: number } | undefined;
	let tapTimer: ReturnType<typeof setTimeout> | undefined;

	const cancelTapTimer = () => {
		clearTimeout(tapTimer);
		tapTimer = undefined;
	};

	onCleanup(cancelTapTimer);

	let stage: HTMLDivElement | undefined;

	const viewport = () => {
		return {
			width: stage?.clientWidth ?? 0,
			height: stage?.clientHeight ?? 0,
		};
	};

	const localPoint = (event: PointerEvent): ViewerPoint => {
		const rect = stage?.getBoundingClientRect();

		return {
			x: event.clientX - (rect?.left ?? 0),
			y: event.clientY - (rect?.top ?? 0),
		};
	};

	const close = () => {
		setTransform(IDENTITY_TRANSFORM);
		props.onOpenChange(false);
	};

	const beginGesture = () => {
		const points = [...pointers.values()];

		if (points.length >= 2) {
			gesture = {
				kind: "pinch",
				start: transform(),
				from: pinchFrame(points[0], points[1]),
			};

			return;
		}

		gesture =
			points.length === 1 && transform().zoom > 1
				? { kind: "pan", start: transform(), origin: points[0] }
				: undefined;
	};

	const onPointerDown = (event: PointerEvent) => {
		stage?.setPointerCapture?.(event.pointerId);
		pointers.set(event.pointerId, localPoint(event));
		setAnimating(false);

		tap =
			pointers.size === 1
				? { point: localPoint(event), at: event.timeStamp }
				: undefined;

		beginGesture();
	};

	const onPointerMove = (event: PointerEvent) => {
		if (!pointers.has(event.pointerId)) return;

		const point = localPoint(event);

		pointers.set(event.pointerId, point);

		if (
			tap &&
			Math.hypot(point.x - tap.point.x, point.y - tap.point.y) > TAP_SLOP
		) {
			tap = undefined;
		}

		const points = [...pointers.values()];

		if (gesture?.kind === "pinch" && points.length >= 2) {
			setTransform(
				pinchTransform(
					gesture.start,
					gesture.from,
					pinchFrame(points[0], points[1]),
					viewport(),
				),
			);

			return;
		}

		if (gesture?.kind === "pan" && points.length === 1) {
			const { start, origin } = gesture;

			const pan = {
				x: start.pan.x + points[0].x - origin.x,
				y: start.pan.y + points[0].y - origin.y,
			};

			setTransform({
				zoom: start.zoom,
				pan: clampViewerPan(pan, start.zoom, viewport()),
			});
		}
	};

	const onPointerEnd = (event: PointerEvent) => {
		pointers.delete(event.pointerId);

		const tapped =
			event.type === "pointerup" &&
			pointers.size === 0 &&
			tap !== undefined &&
			event.timeStamp - tap.at <= TAP_MAX_MS;

		tap = undefined;

		if (tapped) {
			cancelTapTimer();

			tapTimer = setTimeout(() => {
				tapTimer = undefined;
				setChrome((shown) => !shown);
			}, SINGLE_TAP_DELAY_MS);
		}

		if (transform().zoom < SNAP_BACK_ZOOM) setTransform(IDENTITY_TRANSFORM);

		beginGesture();
	};

	const bindStage = (element: HTMLDivElement) => {
		stage = element;

		createDoubleTap(element, {
			onDoubleTap: (event) => {
				cancelTapTimer();
				setAnimating(!prefersReducedMotion());

				setTransform(
					toggleViewerZoom(transform(), localPoint(event), viewport()),
				);
			},
		});
	};

	createEffect(() => {
		if (!props.open) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;

			event.stopImmediatePropagation();
			event.preventDefault();
			close();
		};

		window.addEventListener("keydown", onKeyDown, true);
		onCleanup(() => window.removeEventListener("keydown", onKeyDown, true));
	});

	const bindRoot = (element: HTMLDivElement) => {
		const keepInside = (event: Event) => {
			return event.stopPropagation();
		};

		element.addEventListener("pointerdown", keepInside);
		onCleanup(() => element.removeEventListener("pointerdown", keepInside));
		queueMicrotask(() => element.focus());
	};

	const mediaStyle = () => {
		const { zoom, pan } = transform();

		return {
			transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
			transition: animating()
				? springTransition("transform", springs.overlayIn)
				: "none",
		};
	};

	return (
		<Show when={props.open}>
			<Portal>
				<div
					role="dialog"
					aria-modal="true"
					aria-label={`${props.name}'s screen`}
					data-screen-share-viewer=""
					tabindex="-1"
					ref={bindRoot}
					class="fixed inset-0 z-[70] overflow-hidden bg-black text-white outline-none select-none [-webkit-touch-callout:none]"
				>
					<div
						ref={bindStage}
						data-screen-share-viewer-stage=""
						class="absolute inset-0 touch-none"
						on:pointerdown={onPointerDown}
						on:pointermove={onPointerMove}
						on:pointerup={onPointerEnd}
						on:pointercancel={onPointerEnd}
					>
						<div
							class="absolute inset-0 will-change-transform"
							style={mediaStyle()}
						>
							<VideoSurface stream={props.stream} fit="contain" />
						</div>
					</div>
					<div
						data-screen-share-viewer-chrome=""
						data-hidden={chrome() ? undefined : ""}
						class={cx(
							"pointer-events-none absolute inset-x-0 top-[calc(var(--overlay-top,0px)+8px)] flex items-center justify-between gap-3 px-3 transition-opacity duration-200",
							chrome() ? "opacity-100" : "opacity-0",
						)}
					>
						<span class="truncate rounded-control-sm bg-black/60 px-2 py-1 text-sm font-semibold">
							{props.name}'s screen
						</span>
						<button
							type="button"
							aria-label="Close"
							tabindex={chrome() ? undefined : -1}
							class={cx(
								closeButton,
								"shrink-0",
								chrome() && "pointer-events-auto",
							)}
							onClick={close}
						>
							<CloseIcon />
						</button>
					</div>
				</div>
			</Portal>
		</Show>
	);
};
