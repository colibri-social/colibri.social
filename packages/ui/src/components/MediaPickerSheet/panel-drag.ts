import { blockTouchScroll } from "../../utils/gestures/touch-scroll-block";

export type PanelDragHandlers = {
	enabled: () => boolean;
	canPullGrid: (scroller: HTMLElement) => boolean;
	onStart: () => void;
	onMove: (rise: number) => void;
	onEnd: (velocity: number) => void;
	onGridScroll: (scroller: HTMLElement, touching: boolean) => void;
};

type Sample = {
	y: number;
	at: number;
};

const CLAIM_PX = 8;
const AXIS_RATIO = 1.2;
const VELOCITY_WINDOW_MS = 80;
const MOMENTUM_MS = 600;
const SCROLLER = "[data-emoji-scroller], [data-gif-scroller]";

const createVelocity = () => {
	let samples: Sample[] = [];

	return {
		reset: () => {
			samples = [];
		},
		add: (y: number) => {
			const at = performance.now();

			samples.push({ y, at });

			samples = samples.filter(
				(sample) => at - sample.at <= VELOCITY_WINDOW_MS,
			);
		},
		rise: () => {
			const first = samples.at(0);
			const last = samples.at(-1);

			if (!first || !last || last.at === first.at) return 0;

			return (first.y - last.y) / (last.at - first.at);
		},
	};
};

export const bindHandleDrag = (
	handle: HTMLElement,
	handlers: PanelDragHandlers,
) => {
	const velocity = createVelocity();
	let pointerId: number | null = null;
	let startY = 0;
	let claimed = false;
	let swallowClick = false;

	const onDown = (event: PointerEvent) => {
		if (!event.isPrimary || event.button > 0 || !handlers.enabled()) return;

		pointerId = event.pointerId;
		startY = event.clientY;
		claimed = false;
		swallowClick = false;
		velocity.reset();
		velocity.add(event.clientY);
		handle.setPointerCapture(event.pointerId);
	};

	const onMove = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;

		const rise = startY - event.clientY;

		if (!claimed) {
			if (Math.abs(rise) < CLAIM_PX) return;

			claimed = true;
			swallowClick = true;
			handlers.onStart();
		}

		velocity.add(event.clientY);
		handlers.onMove(rise);
	};

	const onUp = (event: PointerEvent) => {
		if (event.pointerId !== pointerId) return;

		pointerId = null;

		if (!claimed) return;

		claimed = false;
		handlers.onEnd(velocity.rise());
	};

	const onClick = (event: MouseEvent) => {
		if (!swallowClick) return;

		swallowClick = false;
		event.preventDefault();
		event.stopImmediatePropagation();
	};

	handle.addEventListener("pointerdown", onDown);
	handle.addEventListener("pointermove", onMove);
	handle.addEventListener("pointerup", onUp);
	handle.addEventListener("pointercancel", onUp);
	handle.addEventListener("click", onClick, true);

	return () => {
		handle.removeEventListener("pointerdown", onDown);
		handle.removeEventListener("pointermove", onMove);
		handle.removeEventListener("pointerup", onUp);
		handle.removeEventListener("pointercancel", onUp);
		handle.removeEventListener("click", onClick, true);
	};
};

export const bindGridDrag = (
	panel: HTMLElement,
	handlers: PanelDragHandlers,
) => {
	const velocity = createVelocity();
	let scroller: HTMLElement | undefined;
	let startX = 0;
	let startY = 0;
	let claimed = false;
	let touching = false;
	let releasedAt = Number.NEGATIVE_INFINITY;

	const scrollerOf = (target: EventTarget | null) => {
		return target instanceof Element
			? (target.closest<HTMLElement>(SCROLLER) ?? undefined)
			: undefined;
	};

	const onStart = (event: TouchEvent) => {
		const touch = event.touches[0];

		touching = true;
		claimed = false;
		scroller = undefined;

		if (!touch || event.touches.length > 1 || !handlers.enabled()) return;

		const found = scrollerOf(event.target);

		if (!found || !handlers.canPullGrid(found)) return;

		scroller = found;
		startX = touch.clientX;
		startY = touch.clientY;
		velocity.reset();
		velocity.add(touch.clientY);
	};

	const onMove = (event: TouchEvent) => {
		const touch = event.touches[0];

		if (!touch || !scroller) return;

		const dx = touch.clientX - startX;
		const dy = touch.clientY - startY;

		if (!claimed) {
			if (Math.abs(dy) < CLAIM_PX && Math.abs(dx) < CLAIM_PX) return;

			const pullsDown = dy > 0 && Math.abs(dy) > Math.abs(dx) * AXIS_RATIO;

			if (!pullsDown || scroller.scrollTop > 0) {
				scroller = undefined;

				return;
			}

			claimed = true;
			startY = touch.clientY;
			handlers.onStart();
		}

		velocity.add(touch.clientY);
		handlers.onMove(startY - touch.clientY);
	};

	const onEnd = (event: TouchEvent) => {
		if (event.touches.length > 0) return;

		touching = false;
		releasedAt = performance.now();
		scroller = undefined;

		if (!claimed) return;

		claimed = false;
		handlers.onEnd(velocity.rise());
	};

	const onScroll = (event: Event) => {
		const target = scrollerOf(event.target);

		if (!target || target !== event.target || claimed) return;

		const recent = performance.now() - releasedAt < MOMENTUM_MS;

		handlers.onGridScroll(target, touching || recent);
	};

	panel.addEventListener("touchstart", onStart, { passive: true });
	panel.addEventListener("touchmove", onMove, { passive: true });

	const unblock = blockTouchScroll(panel, () => claimed);

	panel.addEventListener("touchend", onEnd);
	panel.addEventListener("touchcancel", onEnd);
	panel.addEventListener("scroll", onScroll, { capture: true, passive: true });

	return () => {
		unblock();
		panel.removeEventListener("touchstart", onStart);
		panel.removeEventListener("touchmove", onMove);
		panel.removeEventListener("touchend", onEnd);
		panel.removeEventListener("touchcancel", onEnd);
		panel.removeEventListener("scroll", onScroll, { capture: true });
	};
};
