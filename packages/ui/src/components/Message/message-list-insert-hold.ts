const HOLD_FRAMES = 8;
const TOLERANCE_PX = 0.5;

type HeldRow = { key: string; top: number };

export type VisibleRow = HeldRow & { element: HTMLElement };

export type InsertHoldOptions = {
	scroller: () => HTMLElement | undefined;
	userScrolling: () => boolean;
};

const rowByKey = (scroller: HTMLElement, key: string) => {
	return scroller.querySelector<HTMLElement>(
		`[data-message-key="${CSS.escape(key)}"]`,
	);
};

export const topVisibleRow = (
	scroller: HTMLElement,
): VisibleRow | undefined => {
	const box = scroller.getBoundingClientRect();
	const rows = scroller.querySelectorAll<HTMLElement>("[data-message-key]");
	let best: VisibleRow | undefined;

	for (const row of rows) {
		const top = row.getBoundingClientRect().top - box.top;
		const key = row.dataset.messageKey;

		if (!key || top < -TOLERANCE_PX || top >= box.height) continue;
		if (!best || top < best.top) best = { key, top, element: row };
	}

	return best;
};

export const createInsertHold = (options: InsertHoldOptions) => {
	let held: HeldRow | undefined;
	let framesLeft = 0;
	let frame: number | undefined;

	const cancel = () => {
		held = undefined;
		framesLeft = 0;

		if (frame !== undefined) cancelAnimationFrame(frame);

		frame = undefined;
	};

	const correct = () => {
		const scroller = options.scroller();

		if (!held || !scroller || options.userScrolling()) {
			cancel();

			return;
		}

		const row = rowByKey(scroller, held.key);

		if (!row) return;

		const top = row.getBoundingClientRect().top;
		const delta = top - scroller.getBoundingClientRect().top - held.top;

		if (Math.abs(delta) > TOLERANCE_PX) scroller.scrollTop += delta;
	};

	const tick = () => {
		frame = undefined;
		correct();

		if (!held) return;

		framesLeft -= 1;

		if (framesLeft <= 0) {
			cancel();

			return;
		}

		frame = requestAnimationFrame(tick);
	};

	const capture = () => {
		const scroller = options.scroller();

		if (!scroller) return;

		if (!held) {
			const row = topVisibleRow(scroller);

			held = row && { key: row.key, top: row.top };
		}

		if (!held) return;

		framesLeft = HOLD_FRAMES;
		queueMicrotask(correct);

		frame ??= requestAnimationFrame(tick);
	};

	return { capture, cancel };
};
