import {
	type Accessor,
	batch,
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	on,
	onCleanup,
	type Setter,
	untrack,
} from "solid-js";
import {
	prefersReducedMotion,
	type SpringConfig,
	springs,
} from "../../utils/motion";
import { focusContainingMessage } from "../Message/message-focus";
import {
	clamp,
	isOnScreen,
	lerpRect,
	type Rect,
	SLIDE_GAP,
	toRect,
} from "./lightbox-geometry";
import type { SpringRunner } from "./lightbox-springs";

export type LightboxPhase = "closed" | "opening" | "open" | "closing";

type TransitionOptions = {
	open: Accessor<boolean>;
	phase: Accessor<LightboxPhase>;
	setPhase: Setter<LightboxPhase>;
	index: Accessor<number>;
	originElement: (index: number) => HTMLElement | null | undefined;
	originRect: Accessor<DOMRect | undefined>;
	viewport: Accessor<{ width: number; height: number }>;
	onResize: () => void;
	fittedRect: (target: number) => Rect;
	zoomed: Accessor<boolean>;
	swipeX: Accessor<number>;
	setSwipeX: Setter<number>;
	dismissY: Accessor<number>;
	setDismissY: Setter<number>;
	setZoom: Setter<number>;
	setPan: Setter<{ x: number; y: number }>;
	setChrome: Setter<boolean>;
	setActionsOpen: Setter<boolean>;
	springRunner: SpringRunner;
	focusOnOpen: () => void;
	onOpened: () => void;
};

const ORIGIN_RADIUS = 12;

const flight: SpringConfig = { stiffness: 380, damping: 36 };

export const createLightboxTransition = (options: TransitionOptions) => {
	const { phase, setPhase, index, viewport, springRunner } = options;
	const [progress, setProgress] = createSignal(0);
	const [fade, setFade] = createSignal(1);
	const [origin, setOrigin] = createSignal<Rect | undefined>();
	let returnFocus: HTMLElement | null = null;
	let previousOverflow = "";

	const mounted = () => {
		return phase() !== "closed";
	};

	const originFor = (target: number): Rect | undefined => {
		const element = options.originElement(target);

		if (element) return toRect(element.getBoundingClientRect());

		const rect = target === untrack(index) ? options.originRect() : undefined;

		if (rect) return toRect(rect);

		return undefined;
	};

	const currentRect = createMemo((): Rect => {
		const target = options.fittedRect(index());
		const from = origin();

		if (!from || phase() === "open") return target;

		return lerpRect(from, target, progress());
	});

	const radius = () => {
		if (!origin() || phase() === "open") return 0;

		return ORIGIN_RADIUS * (1 - progress());
	};

	const dismissRatio = () => {
		return Math.min(
			1,
			Math.abs(options.dismissY()) / (viewport().height * 0.45),
		);
	};

	const backdropOpacity = () => {
		const base = origin() ? progress() : fade();

		return clamp(base, 0, 1) * (1 - dismissRatio() * 0.85);
	};

	const lockScroll = () => {
		previousOverflow = document.documentElement.style.overflow;
		document.documentElement.style.overflow = "hidden";
	};

	const unlockScroll = () => {
		document.documentElement.style.overflow = previousOverflow;
	};

	const restoreFocus = () => {
		// A shortcut or click may already have moved focus during the closing animation.
		const active = document.activeElement;

		if (
			active &&
			active !== document.body &&
			!active.closest("[data-lightbox]")
		) {
			return;
		}

		const tile = options.originElement(index());

		const target =
			tile?.querySelector<HTMLElement>("button, a, [tabindex]") ??
			tile ??
			returnFocus;

		target?.focus({ preventScroll: true });
	};

	const finishClose = () => {
		springRunner.stopSpring();

		batch(() => {
			setPhase("closed");
			options.setActionsOpen(false);
			setOrigin(undefined);
			options.setSwipeX(0);
			options.setDismissY(0);
			options.setZoom(1);
			options.setPan({ x: 0, y: 0 });
			options.setChrome(true);
		});

		unlockScroll();
		window.removeEventListener("resize", options.onResize);
		restoreFocus();
	};

	// Let arrow keys work as soon as Escape closes a message attachment.
	const focusMessage = () => {
		focusContainingMessage(options.originElement(index()) ?? returnFocus);
	};

	const openViewer = () => {
		returnFocus = document.activeElement as HTMLElement | null;
		options.onResize();
		lockScroll();
		window.addEventListener("resize", options.onResize);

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
			options.setChrome(true);
			setPhase("opening");
		});

		queueMicrotask(() => options.focusOnOpen());

		const done = flies
			? springRunner.runSpring(0, 1, flight, setProgress)
			: springRunner.runSpring(0, 1, springs.overlayIn, setFade);

		void done.then(() => {
			if (phase() !== "opening") return;

			batch(() => {
				setOrigin(undefined);
				setProgress(1);
				setFade(1);
				setPhase("open");
			});

			options.onOpened();
		});
	};

	const closeViewer = () => {
		if (phase() === "closed" || phase() === "closing") return;

		const reduced = prefersReducedMotion();
		const to = options.zoomed() || reduced ? undefined : originFor(index());

		const start: Rect = {
			...currentRect(),
			top: currentRect().top + options.dismissY(),
		};

		const flies = !!to && isOnScreen(to, viewport().width, viewport().height);

		batch(() => {
			setPhase("closing");
			options.setSwipeX(0);
			options.setZoom(1);
			options.setPan({ x: 0, y: 0 });
		});

		if (flies && to) {
			batch(() => {
				options.setDismissY(0);
				setOrigin(to);
				setProgress(1);
			});

			const lift = start.top - options.fittedRect(index()).top;
			const startProgress = 1;

			void springRunner
				.runSpring(startProgress, 0, flight, (value) => {
					batch(() => {
						setProgress(value);
						options.setDismissY(lift * value);
					});
				})
				.then(finishClose);

			return;
		}

		const fromFade = fade() * (1 - dismissRatio());

		void springRunner
			.runSpring(fromFade, 0, springs.overlayIn, setFade)
			.then(finishClose);
	};

	createEffect(
		on(options.open, (isOpen) => {
			if (isOpen && (phase() === "closed" || phase() === "closing")) {
				if (phase() === "closing") finishClose();

				openViewer();
			} else if (!isOpen && mounted()) {
				closeViewer();
			}
		}),
	);

	onCleanup(() => {
		if (mounted()) {
			unlockScroll();
			window.removeEventListener("resize", options.onResize);
		}
	});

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
				transform: `translate3d(${options.swipeX()}px, ${options.dismissY()}px, 0) scale(${scale * fadeScale})`,
			};
		}

		const rect = options.fittedRect(index() + offset);
		const shift = offset * (viewport().width + SLIDE_GAP) + options.swipeX();

		return {
			left: `${rect.left}px`,
			top: `${rect.top}px`,
			width: `${rect.width}px`,
			height: `${rect.height}px`,
			transform: `translate3d(${shift}px, 0, 0)`,
		};
	};

	return { dismissRatio, backdropOpacity, slideStyle, focusMessage };
};
