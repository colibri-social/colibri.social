import { type Accessor, batch, createSignal, untrack } from "solid-js";
import type { VirtualizerHandle } from "virtua/solid";
import { createFocusRetention } from "../../utils/focus-retention";

export type FeedFocusOptions = {
	scroller: Accessor<HTMLElement | undefined>;
	feed: () => HTMLElement | undefined;
	handle: () => VirtualizerHandle | undefined;
	startMargin: Accessor<number>;
	keys: () => readonly string[];
	indexOf: () => Map<string, number>;
	interrupt: () => void;
	loadMore: () => void;
};

const keyFromEvent = (event: Event) => {
	return (event.target as Element | null)?.closest?.<HTMLElement>(
		"[data-message-key]",
	)?.dataset.messageKey;
};

export const createFeedFocus = (options: FeedFocusOptions) => {
	const [focusedKey, setFocusedKey] = createSignal<string>();
	const [touchedKey, setTouchedKey] = createSignal<string>();
	const [activeKey, setActiveKey] = createSignal<string>();
	const retainFocus = createFocusRetention();

	let focusWasVisible = false;
	let lastFocusedRow: string | undefined;

	const elementFor = (key: string) => {
		return (
			options
				.feed()
				?.querySelector<HTMLElement>(
					`[data-message-key="${CSS.escape(key)}"]`,
				) ?? undefined
		);
	};

	const focusKey = (key: string) => {
		const index = options.indexOf().get(key);

		if (index === undefined) return false;

		batch(() => {
			setActiveKey(key);
			setFocusedKey(key);
		});

		const element = elementFor(key);

		if (!element) return false;

		element.focus({ preventScroll: true });
		options.handle()?.scrollToIndex(index, { align: "nearest" });

		return true;
	};

	// Stay in the current viewport even when the virtual list has mounted offscreen rows.
	const focusHistory = () => {
		const bounds = options.scroller()?.getBoundingClientRect();

		const feed = options.feed();

		if (!bounds || !feed) return;

		const rows = feed.querySelectorAll<HTMLElement>("[data-message-key]");
		let last = feed;

		for (const row of rows) {
			const rect = row.getBoundingClientRect();

			if (
				rect.bottom <= bounds.top ||
				rect.top >= bounds.bottom ||
				!rect.height
			) {
				continue;
			}

			last = row;

			if (row.dataset.messageKey === lastFocusedRow) break;
		}

		last.focus({ preventScroll: true });
	};

	const restoreFocusNear = (index: number) => {
		const active = document.activeElement;

		if (active && active !== document.body && active.isConnected) return;

		const all = options.keys();
		const key = all[Math.min(index, all.length - 1)];

		setFocusedKey(undefined);

		if (key !== undefined && focusWasVisible) focusKey(key);
	};

	const clear = () => {
		focusWasVisible = false;
		lastFocusedRow = undefined;

		batch(() => {
			setFocusedKey(undefined);
			setTouchedKey(undefined);
			setActiveKey(undefined);
		});
	};

	const pageFrom = (index: number, direction: 1 | -1) => {
		const element = options.scroller();
		const handle = options.handle();

		if (!element || !handle) return index + direction;

		const target = handle.findItemIndex(
			untrack(options.startMargin) +
				handle.getItemOffset(index) +
				direction * element.clientHeight * 0.9,
		);

		return target === index ? index + direction : target;
	};

	const nextIndex = (key: string, index: number) => {
		switch (key) {
			case "ArrowUp":
				return index - 1;
			case "ArrowDown":
				return index + 1;
			case "PageUp":
				return pageFrom(index, -1);
			case "PageDown":
				return pageFrom(index, 1);
			case "Home":
				return 0;
			case "End":
				return options.keys().length - 1;
			default:
				return undefined;
		}
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (
			event.defaultPrevented ||
			event.isComposing ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return;
		}

		const target = event.target as HTMLElement | null;
		const key = target?.dataset?.messageKey;

		if (key === undefined || !target?.matches("[data-message]")) return;

		const index = options.indexOf().get(key);

		if (index === undefined) return;

		const next = nextIndex(event.key, index);

		if (next === undefined) return;

		event.preventDefault();
		options.interrupt();

		const all = options.keys();
		const clamped = Math.max(0, Math.min(all.length - 1, next));

		if (clamped === index) {
			if (next < 0) options.loadMore();

			return;
		}

		const nextKey = all[clamped];

		if (nextKey !== undefined) focusKey(nextKey);
	};

	const onFocusIn = (event: FocusEvent) => {
		const key = keyFromEvent(event);

		if (key === undefined) return;

		if ((event.target as Element).matches("[data-message]")) {
			lastFocusedRow = key;
		}

		focusWasVisible = !!(event.target as Element).matches?.(":focus-visible");

		batch(() => {
			setFocusedKey(key);
			setTouchedKey(key);
			setActiveKey(key);
		});
	};

	const onFocusOut = (event: FocusEvent) => {
		if (retainFocus(event)) return;

		const next = event.relatedTarget as Node | null;

		if (next && options.feed()?.contains(next)) return;

		setFocusedKey(undefined);
	};

	const onTouch = (event: Event) => {
		const key = keyFromEvent(event);

		if (key !== undefined) setTouchedKey(key);
	};

	return {
		focusedKey,
		touchedKey,
		activeKey,
		setActiveKey,
		elementFor,
		focusKey,
		focusHistory,
		restoreFocusNear,
		clear,
		onKeyDown,
		onFocusIn,
		onFocusOut,
		onTouch,
	};
};
