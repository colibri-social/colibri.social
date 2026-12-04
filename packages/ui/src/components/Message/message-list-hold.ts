import { createSignal } from "solid-js";

const HOLD_MARGIN_PX = 8;
const HOLD_START_MS = 1000;
const HOLD_SETTLE_MS = 400;

type ViewHold = {
	key: string;
	anchor: number;
	until: number;
	bottom: boolean;
};

export type ViewHoldOptions = {
	scroller: () => HTMLElement | undefined;
	elementFor: (key: string) => HTMLElement | undefined;
	hasKey: (key: string) => boolean;
	bottomInset: () => number;
	followsBottom: () => boolean;
	measureDistance: () => number;
	repinDistance: number;
	unpin: () => void;
	settleScroll: (top: number) => void;
	beforeHold: () => void;
};

export const createViewHold = (options: ViewHoldOptions) => {
	const [heldKey, setHeldKey] = createSignal<string>();

	let hold: ViewHold | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let keyboardOffset = 0;

	const release = () => {
		clearTimeout(timer);
		timer = undefined;
		hold = undefined;
		setHeldKey(undefined);
	};

	const armRelease = () => {
		if (!hold) return;

		clearTimeout(timer);

		timer = setTimeout(
			release,
			Math.max(HOLD_SETTLE_MS, hold.until - performance.now()),
		);
	};

	const visibleBand = (element: HTMLElement) => {
		const box = element.getBoundingClientRect();

		return {
			top: box.top + keyboardOffset,
			bottom: box.bottom - options.bottomInset(),
		};
	};

	const place = (current: ViewHold, element: HTMLElement) => {
		const row = options.elementFor(current.key);

		if (!row) return;

		const band = visibleBand(element);
		const rect = row.getBoundingClientRect();
		const lowest = band.bottom - HOLD_MARGIN_PX - rect.height;
		const highest = band.top + HOLD_MARGIN_PX;
		const bottomGap = element.scrollHeight - element.clientHeight;

		const wanted = current.bottom
			? Math.max(rect.top - (bottomGap - element.scrollTop), highest)
			: Math.max(Math.min(band.top + current.anchor, lowest), highest);

		const delta = rect.top - wanted;

		if (Math.abs(delta) > 0.5) element.scrollTop += delta;

		options.settleScroll(element.scrollTop);

		if (current.bottom && options.measureDistance() > options.repinDistance) {
			current.bottom = false;
			current.anchor = row.getBoundingClientRect().top - band.top;
			options.unpin();
		}
	};

	const follow = () => {
		const element = options.scroller();
		const current = hold;

		if (!current || !element) return false;

		if (!options.hasKey(current.key)) {
			release();

			return false;
		}

		place(current, element);
		armRelease();

		return true;
	};

	const holdInView = (key: string) => {
		const element = options.scroller();
		const row = options.elementFor(key);

		if (!element || !row || !options.hasKey(key)) return false;

		options.beforeHold();

		const next: ViewHold = {
			key,
			anchor: row.getBoundingClientRect().top - visibleBand(element).top,
			until: performance.now() + HOLD_START_MS,
			bottom: options.followsBottom(),
		};

		hold = next;
		setHeldKey(key);
		place(next, element);
		next.anchor = row.getBoundingClientRect().top - visibleBand(element).top;
		armRelease();

		return true;
	};

	const setKeyboardOffset = (offset: number) => {
		keyboardOffset = offset;
		follow();
	};

	const dispose = () => {
		clearTimeout(timer);
	};

	return {
		heldKey,
		release,
		follow,
		holdInView,
		setKeyboardOffset,
		dispose,
	};
};
