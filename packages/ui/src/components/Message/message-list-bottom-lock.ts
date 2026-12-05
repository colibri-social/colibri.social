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
};

export const createBottomLock = (options: BottomLockOptions) => {
	let frame = 0;
	let active = false;
	let frozen = false;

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

				return;
			}

			frame = requestAnimationFrame(step);
		};

		frame = requestAnimationFrame(step);
	};

	const killMomentum = () => {
		const element = options.scroller();

		if (!element || frozen) return;

		const previous = element.style.overflowY;

		frozen = true;
		element.style.overflowY = "hidden";

		requestAnimationFrame(() => {
			element.style.overflowY = previous;
			frozen = false;
		});
	};

	return {
		active: () => active,
		start,
		cancel,
		killMomentum,
	};
};
