import { type Accessor, batch, createSignal, untrack } from "solid-js";
import type { VirtualizerHandle } from "virtua/solid";
import { createFocusRetention } from "../../utils/focus-retention";
import { prefersReducedMotion } from "../../utils/motion";

import { messageRowFor } from "./message-focus";

export type FeedFocusOptions = {
	scroller: Accessor<HTMLElement | undefined>;
	feed: () => HTMLElement | undefined;
	handle: () => VirtualizerHandle | undefined;
	startMargin: Accessor<number>;
	bottomInset: Accessor<number>;
	scrollToEnd: (index: number) => void;
	keys: () => readonly string[];
	indexOf: () => Map<string, number>;
	interrupt: () => void;
	loadMore: () => void;
};

const keyFromEvent = (event: Event) => {
	return messageRowFor(event.target as Element | null)?.dataset.messageKey;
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

	const reveal = (index: number, event?: KeyboardEvent) => {
		const action = event?.key;
		const handle = options.handle();
		const scroller = options.scroller();

		if (!handle || !scroller) return;

		if (
			action === "End" ||
			(action === "PageDown" && index === options.keys().length - 1)
		) {
			options.scrollToEnd(index);

			return;
		}

		const arrow = action === "ArrowUp" || action === "ArrowDown";

		if (!arrow && action !== "PageDown" && action !== "PageUp") {
			handle.scrollToIndex(index, { align: "nearest" });

			return;
		}

		// Keep context around the row without pushing tall messages out of view.
		const inset = options.bottomInset();
		const height = scroller.clientHeight - inset;
		const size = handle.getItemSize(index);
		const margin = Math.max(0, Math.min(height * 0.15, (height - size) / 2));

		const top =
			options.startMargin() + handle.getItemOffset(index) - scroller.scrollTop;

		const bottom = top + size;

		// Repeated keys would restart the smooth scroll before it reaches the row.
		const distance = Math.max(margin - top, bottom - height + margin);

		const smooth =
			arrow && !event?.repeat && distance < height && !prefersReducedMotion();

		if (top < margin) {
			handle.scrollToIndex(index, { align: "start", offset: -margin, smooth });
		} else if (bottom > height - margin) {
			handle.scrollToIndex(index, {
				align: "end",
				offset: margin + inset,
				smooth,
			});
		} else {
			// A previous smooth scroll could still carry this row out of view.
			scroller.scrollTo({ top: scroller.scrollTop, behavior: "instant" });
		}
	};

	const focusKey = (key: string, event?: KeyboardEvent) => {
		const index = options.indexOf().get(key);

		if (index === undefined) return false;

		batch(() => {
			setActiveKey(key);
			setFocusedKey(key);
		});

		const element = elementFor(key);

		if (!element) return false;

		element.focus({ preventScroll: true });
		reveal(index, event);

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

		// Wheel scrolling can leave the focused row mounted outside the viewport.
		const top = untrack(options.startMargin) + handle.getItemOffset(index);
		const height = element.clientHeight - options.bottomInset();

		const start = Math.max(
			element.scrollTop,
			Math.min(top, element.scrollTop + height - 1),
		);

		const target = handle.findItemIndex(start + direction * height * 0.9);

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
			// Wheel scrolling can hide the focused row. Keep the requested edge
			// stable even when the message is taller than the viewport.
			if (next < 0 || event.key === "Home") {
				options.handle()?.scrollToIndex(index, { align: "start" });
			} else {
				options.scrollToEnd(index);
			}

			if (next < 0) options.loadMore();

			return;
		}

		const nextKey = all[clamped];

		if (nextKey !== undefined) focusKey(nextKey, event);
	};

	const onFocusIn = (event: FocusEvent) => {
		const key = keyFromEvent(event);

		if (key === undefined) return;

		lastFocusedRow = key;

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
