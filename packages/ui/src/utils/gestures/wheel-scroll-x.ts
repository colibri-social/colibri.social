import { onCleanup } from "solid-js";
import { prefersReducedMotion } from "../motion";

const LINE_HEIGHT_PX = 16;
const EASE_FACTOR = 0.25;
const MIN_STEP_PX = 1;

const wheelDelta = (event: WheelEvent, element: HTMLElement) => {
	if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) {
		return event.deltaY * LINE_HEIGHT_PX;
	}

	if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) {
		return event.deltaY * element.clientWidth;
	}

	return event.deltaY;
};

export const createWheelScrollX = (element: HTMLElement) => {
	let target: number | undefined;
	let written = 0;
	let frame = 0;

	const stop = () => {
		cancelAnimationFrame(frame);
		frame = 0;
		target = undefined;
	};

	const step = () => {
		if (target === undefined) return;

		const distance = target - element.scrollLeft;

		if (Math.abs(distance) <= MIN_STEP_PX) {
			element.scrollLeft = target;
			stop();

			return;
		}

		if (Math.abs(element.scrollLeft - written) > MIN_STEP_PX) {
			stop();

			return;
		}

		const move = Math.max(MIN_STEP_PX, Math.abs(distance) * EASE_FACTOR);

		element.scrollLeft += Math.sign(distance) * move;
		written = element.scrollLeft;
		frame = requestAnimationFrame(step);
	};

	const onWheel = (event: WheelEvent) => {
		if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) {
			stop();

			return;
		}

		const max = element.scrollWidth - element.clientWidth;

		if (max <= 0) return;

		if (
			target !== undefined &&
			Math.abs(element.scrollLeft - written) > MIN_STEP_PX
		) {
			stop();
		}

		const delta = wheelDelta(event, element);
		const from = target ?? element.scrollLeft;

		if (delta < 0 && from <= 0) return;
		if (delta > 0 && from >= max) return;

		event.preventDefault();
		target = Math.min(max, Math.max(0, from + delta));

		if (prefersReducedMotion()) {
			element.scrollLeft = target;
			stop();

			return;
		}

		if (frame) return;

		written = element.scrollLeft;
		frame = requestAnimationFrame(step);
	};

	element.addEventListener("wheel", onWheel, { passive: false });
	element.addEventListener("pointerdown", stop);

	onCleanup(() => {
		stop();
		element.removeEventListener("wheel", onWheel);
		element.removeEventListener("pointerdown", stop);
	});
};
