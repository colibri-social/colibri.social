import {
	type Accessor,
	batch,
	createSignal,
	onCleanup,
	type Setter,
} from "solid-js";
import { blockTouchScroll, createLongPress } from "../../utils/gestures";
import { motionScale, prefersReducedMotion } from "../../utils/motion";
import { clamp } from "./lightbox-geometry";
import { createPointerTracker } from "./lightbox-pointers";
import { type SpringRunner, settle } from "./lightbox-springs";
import { createLightboxTaps, TAP_MAX_MS, TAP_SLOP_PX } from "./lightbox-taps";
import type { LightboxPhase } from "./lightbox-transition";
import { type LightboxZoom, MAX_ZOOM } from "./lightbox-zoom";

type Point = { x: number; y: number };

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

type GestureOptions = {
	phase: Accessor<LightboxPhase>;
	index: Accessor<number>;
	count: Accessor<number>;
	viewport: Accessor<{ width: number; height: number }>;
	desktop: Accessor<boolean>;
	zoom: Accessor<number>;
	setZoom: Setter<number>;
	pan: Accessor<Point>;
	setPan: Setter<Point>;
	zoomed: Accessor<boolean>;
	setZoomAnimating: Setter<boolean>;
	swipeX: Accessor<number>;
	setSwipeX: Setter<number>;
	dismissY: Accessor<number>;
	setDismissY: Setter<number>;
	setChrome: Setter<boolean>;
	currentIsVideo: Accessor<boolean>;
	hasImageActions: Accessor<boolean>;
	openActions: () => void;
	go: (direction: -1 | 1, velocity?: number) => void;
	requestClose: () => void;
	springRunner: SpringRunner;
	zoomControls: LightboxZoom;
};

const AXIS_LOCK_PX = 8;
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 0.6;
const SWIPE_VELOCITY = 0.45;

const LONG_PRESS_TARGET =
	'[data-lightbox-slide="0"] [data-lightbox-media], [data-lightbox-slide="0"] [data-video-player]';

export const createLightboxGestures = (options: GestureOptions) => {
	const {
		phase,
		index,
		zoom,
		setZoom,
		pan,
		setPan,
		swipeX,
		setSwipeX,
		dismissY,
		setDismissY,
		springRunner,
		zoomControls,
	} = options;

	const [pointerKind, setPointerKind] = createSignal("mouse");

	const { pointers, velocity, track, resetSamples, pinchState } =
		createPointerTracker();

	const taps = createLightboxTaps({
		desktop: options.desktop,
		zoomed: options.zoomed,
		currentIsVideo: options.currentIsVideo,
		setChrome: options.setChrome,
		mediaHit: zoomControls.mediaHit,
		toggleZoom: zoomControls.toggleZoom,
		requestClose: options.requestClose,
	});

	let stage: HTMLDivElement | undefined;
	let pressStart: Point | undefined;
	let gesture: Gesture = { kind: "idle" };
	let multiTouch = false;
	const pendingStart = { x: 0, y: 0 };

	const capture = (pointerId: number) => {
		try {
			if (!stage?.hasPointerCapture(pointerId)) {
				stage?.setPointerCapture(pointerId);
			}
		} catch {}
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

		springRunner.stopSpring();
		options.setZoomAnimating(false);

		if (pointers.size === 2 && !options.currentIsVideo()) {
			for (const id of pointers.keys()) capture(id);

			const state = pinchState();
			const point = zoomControls.centerOffset(state.midX, state.midY);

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

		resetSamples();
		track(event.clientX, event.clientY);

		gesture = options.zoomed()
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
			const point = zoomControls.centerOffset(state.midX, state.midY);

			batch(() => {
				setZoom(scale);

				setPan(
					zoomControls.clampPan(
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
				zoomControls.clampPan(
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
			taps.cancelTap();
		}

		if (gesture.kind === "swipe") {
			const raw = event.clientX - pendingStart.x;

			const atEdge =
				(raw > 0 && index() === 0) ||
				(raw < 0 && index() === options.count() - 1);

			setSwipeX(atEdge ? raw * 0.3 : raw);

			return;
		}

		if (gesture.kind === "dismiss") {
			setDismissY(event.clientY - pendingStart.y);
		}
	};

	const onPointerUp = (event: PointerEvent) => {
		if (!pointers.has(event.pointerId)) return;

		pointers.delete(event.pointerId);

		const current = gesture;

		if (current.kind === "pinch") {
			if (pointers.size === 1) {
				const [remaining] = [...pointers.values()] as [Point];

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
				options.setZoomAnimating(!prefersReducedMotion());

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
			taps.mouseClick(event);

			return;
		}

		if (current.kind === "pending") {
			const elapsed = performance.now() - current.at;

			if (
				elapsed < TAP_MAX_MS * motionScale() &&
				event.pointerType !== "mouse"
			) {
				taps.handleTap(event);
			}

			return;
		}

		if (current.kind === "swipe") {
			const distance = options.viewport().width * 0.25;
			const dx = swipeX();

			const direction =
				dx < -distance || speed.x < -SWIPE_VELOCITY
					? 1
					: dx > distance || speed.x > SWIPE_VELOCITY
						? -1
						: 0;

			const target = index() + direction;

			if (direction !== 0 && target >= 0 && target < options.count()) {
				options.go(direction as -1 | 1, speed.x * 1000);

				return;
			}

			void springRunner.runSpring(dx, 0, settle, setSwipeX, speed.x * 1000);

			return;
		}

		if (current.kind === "dismiss") {
			const dy = dismissY();

			if (
				Math.abs(dy) > DISMISS_DISTANCE ||
				Math.abs(speed.y) > DISMISS_VELOCITY
			) {
				options.requestClose();

				return;
			}

			void springRunner.runSpring(
				dy,
				0,
				settle,
				setDismissY,
				speed.y * 1000,
				"dismiss",
			);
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
		if (!longPressReady() || !options.hasImageActions()) return;

		gesture = { kind: "idle" };
		taps.cancelTap();
		options.openActions();
	};

	const bindStage = (element: HTMLDivElement) => {
		stage = element;

		createLongPress(element, {
			moveCancel: TAP_SLOP_PX,
			enabled: () => phase() === "open" && pointerKind() !== "mouse",
			shouldStart: (event) => {
				const target = event.target as Element | null;

				return (
					options.hasImageActions() &&
					!target?.closest("[data-video-controls]") &&
					!!target?.closest(LONG_PRESS_TARGET)
				);
			},
			onLongPress: openImageActions,
		});

		onCleanup(
			blockTouchScroll(
				element,
				() => gesture.kind !== "idle" && gesture.kind !== "pending",
			),
		);
	};

	const trackPointerKind = (element: HTMLDivElement) => {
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
		void springRunner.runSpring(swipeX(), 0, settle, setSwipeX);

		void springRunner.runSpring(
			dismissY(),
			0,
			settle,
			setDismissY,
			0,
			"dismiss",
		);
	};

	const nativeImageDrag = () => {
		return pointerKind() === "mouse" && !options.zoomed();
	};

	const onDragStart = (event: DragEvent) => {
		const target = event.target as Element | null;
		const media = target?.closest('[data-lightbox-slide="0"] img');

		if (!nativeImageDrag() || !media || options.currentIsVideo()) {
			event.preventDefault();

			return;
		}

		pointers.clear();
		gesture = { kind: "idle" };
		pressStart = undefined;
		resetSamples();
	};

	return {
		pointerKind,
		nativeImageDrag,
		bindStage,
		trackPointerKind,
		onPointerDown,
		onPointerMove,
		onPointerUp,
		onPointerCancel,
		onDragStart,
	};
};
