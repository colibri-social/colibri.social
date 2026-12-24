import type { Accessor } from "solid-js";
import {
	BOTTOM_LOCK_MAX_MS,
	BOTTOM_LOCK_QUIET_MS,
	REPIN_PX,
} from "./message-list-constants";

export type BottomLockOptions = {
	scroller: Accessor<HTMLElement | undefined>;
	stickToBottom: () => void;
	measureDistance: () => number;
	onRest?: () => void;
};

export const createBottomLock = (options: BottomLockOptions) => {
	let frame = 0;
	let active = false;

	const cancel = () => {
		active = false;
		cancelAnimationFrame(frame);
	};

	const start = () => {
		cancel();

		active = true;

		const startedAt = performance.now();
		let lastHeight = -1;
		let quietSince = startedAt;

		const step = () => {
			const element = options.scroller();

			if (!element || !active) return;

			options.stickToBottom();

			const now = performance.now();
			const height = element.scrollHeight;
			const resting = options.measureDistance() <= REPIN_PX;

			if (height !== lastHeight || !resting) quietSince = now;

			lastHeight = height;

			if (
				now - quietSince >= BOTTOM_LOCK_QUIET_MS ||
				now - startedAt >= BOTTOM_LOCK_MAX_MS
			) {
				active = false;
				options.onRest?.();

				return;
			}

			frame = requestAnimationFrame(step);
		};

		frame = requestAnimationFrame(step);
	};

	let momentumFrame = 0;
	let restoreMomentum: (() => void) | undefined;

	const releaseMomentum = () => {
		cancelAnimationFrame(momentumFrame);
		restoreMomentum?.();
		restoreMomentum = undefined;
	};

	const killMomentum = () => {
		const element = options.scroller();

		if (!element || restoreMomentum) return;

		const previous = element.style.overflowY;

		element.style.overflowY = "hidden";

		restoreMomentum = () => {
			element.style.overflowY = previous;
		};

		momentumFrame = requestAnimationFrame(releaseMomentum);
	};

	const dispose = () => {
		cancel();
		releaseMomentum();
	};

	return {
		active: () => active,
		start,
		cancel,
		killMomentum,
		dispose,
	};
};
