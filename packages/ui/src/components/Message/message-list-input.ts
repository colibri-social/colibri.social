import { SCROLL_KEYS, USER_SCROLL_MS } from "./message-list-constants";

export type ScrollInputOptions = {
	release: () => void;
	interrupt: () => void;
	touchStart: () => void;
};

const dropStrayCaret = () => {
	const selection = window.getSelection();

	if (selection?.type !== "Caret") return;

	const node = selection.anchorNode;
	const element = node instanceof HTMLElement ? node : node?.parentElement;

	if (element?.isContentEditable) return;

	selection.removeAllRanges();
};

export const createScrollInput = (options: ScrollInputOptions) => {
	let touching = false;
	let pointerHeld = false;
	let userScrollAt = Number.NEGATIVE_INFINITY;

	const markUserScroll = () => {
		userScrollAt = performance.now();
	};

	const userScrolling = () => {
		return (
			touching ||
			pointerHeld ||
			performance.now() - userScrollAt < USER_SCROLL_MS
		);
	};

	const onWheel = () => {
		markUserScroll();
		options.release();
		options.interrupt();
	};

	const onScrollKey = (event: KeyboardEvent) => {
		if (!SCROLL_KEYS.has(event.key)) return;

		markUserScroll();
		options.release();
	};

	const onPointerDown = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return;

		pointerHeld = true;
		markUserScroll();
		options.release();

		const release = () => {
			pointerHeld = false;
			markUserScroll();
			window.removeEventListener("pointerup", release, true);
			window.removeEventListener("pointercancel", release, true);
		};

		window.addEventListener("pointerup", release, true);
		window.addEventListener("pointercancel", release, true);
	};

	const onTouchStart = () => {
		touching = true;
		dropStrayCaret();
		options.release();
		options.touchStart();
	};

	const onTouchEnd = () => {
		touching = false;
	};

	const attach = (element: HTMLElement) => {
		element.addEventListener("wheel", onWheel, { passive: true });
		element.addEventListener("keydown", onScrollKey);
		element.addEventListener("pointerdown", onPointerDown);
		element.addEventListener("touchmove", markUserScroll, { passive: true });
		element.addEventListener("touchstart", onTouchStart, { passive: true });
		element.addEventListener("touchend", onTouchEnd, { passive: true });
		element.addEventListener("touchcancel", onTouchEnd, { passive: true });

		return () => {
			element.removeEventListener("wheel", onWheel);
			element.removeEventListener("keydown", onScrollKey);
			element.removeEventListener("pointerdown", onPointerDown);
			element.removeEventListener("touchmove", markUserScroll);
			element.removeEventListener("touchstart", onTouchStart);
			element.removeEventListener("touchend", onTouchEnd);
			element.removeEventListener("touchcancel", onTouchEnd);
		};
	};

	return {
		attach,
		userScrolling,
		touching: () => touching,
	};
};
