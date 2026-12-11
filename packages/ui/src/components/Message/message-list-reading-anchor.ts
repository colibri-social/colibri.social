import { topVisibleRow } from "./message-list-insert-hold";

const TOLERANCE_PX = 0.5;

export type ReadingAnchorOptions = {
	scroller: () => HTMLElement | undefined;
	eligible: () => boolean;
	quietMs: number;
};

export const createReadingAnchor = (options: ReadingAnchorOptions) => {
	let row: HTMLElement | undefined;
	let top = 0;
	let scrollTop = 0;
	let lastScrollAt = Number.NEGATIVE_INFINITY;

	const offsetOf = (element: HTMLElement, scroller: HTMLElement) => {
		return (
			element.getBoundingClientRect().top - scroller.getBoundingClientRect().top
		);
	};

	const record = () => {
		const scroller = options.scroller();

		if (!scroller) return;

		scrollTop = scroller.scrollTop;

		if (row?.isConnected) {
			const offset = offsetOf(row, scroller);

			if (offset >= -TOLERANCE_PX && offset < scroller.clientHeight) {
				top = offset;

				return;
			}
		}

		const next = topVisibleRow(scroller);

		row = next?.element;
		top = next?.top ?? 0;
	};

	const correct = () => {
		const scroller = options.scroller();

		if (!scroller || !row?.isConnected) {
			record();

			return;
		}

		const quiet = performance.now() - lastScrollAt >= options.quietMs;
		const unscrolled = Math.abs(scroller.scrollTop - scrollTop) <= TOLERANCE_PX;

		if (quiet && unscrolled && options.eligible()) {
			const delta = offsetOf(row, scroller) - top;

			if (Math.abs(delta) > TOLERANCE_PX) scroller.scrollTop += delta;
		}

		record();
	};

	const onScroll = () => {
		lastScrollAt = performance.now();
		record();
	};

	return { onScroll, correct };
};
