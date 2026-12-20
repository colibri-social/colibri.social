import {
	type Accessor,
	createEffect,
	createMemo,
	createRenderEffect,
	createSignal,
	type JSX,
	on,
	onCleanup,
} from "solid-js";
import { useTypingSincePointer } from "../../utils/gestures";
import { createSlot } from "../../utils/slot";
import { mediaCoversPage } from "../Media/media-cover";
import {
	bodyChildOf,
	clipBottomOf,
	clippingAncestors,
	clipTopOf,
	containsPoint,
	coveredInPage,
	overlayOutside,
	supportsTopLayer,
	TOOLBAR_END_INSET,
} from "./message-toolbar-geometry";
import { useToolbarOwner } from "./message-toolbar-owner";

const FOCUS_RETURN_MS = 1000;

type MessageToolbarOptions = {
	row: () => HTMLElement | undefined;
	toolbar: () => JSX.Element;
	toolbarOpen: () => boolean;
	editing: () => boolean;
	mobile: () => boolean;
	keyboardFocus: Accessor<boolean>;
};

export const useMessageToolbar = (options: MessageToolbarOptions) => {
	const [toolbarArmed, setToolbarArmed] = createSignal(false);

	const arm = () => {
		if (!toolbarArmed()) setToolbarArmed(true);
	};

	const toolbarMounted = createMemo(
		() => toolbarArmed() || options.toolbarOpen(),
	);

	const toolbar = createSlot(() =>
		toolbarMounted() ? options.toolbar() : undefined,
	);

	const showToolbar = () => {
		return (
			!options.editing() &&
			(toolbarMounted() ? toolbar.has() : !options.mobile())
		);
	};

	const typing = useTypingSincePointer();
	const [pointerInside, setPointerInside] = createSignal(false);
	const [pointerOnToolbar, setPointerOnToolbar] = createSignal(false);
	const [focusInside, setFocusInside] = createSignal(false);
	const [returning, setReturning] = createSignal(false);
	const [outOfClip, setOutOfClip] = createSignal(false);
	const [layer, setLayer] = createSignal<HTMLDivElement>();
	const [overlayOpen, setOverlayOpen] = createSignal(false);
	let pointer: { x: number; y: number } | undefined;

	const owner = useToolbarOwner({
		element: options.row,
		held: options.toolbarOpen,
		arrive: (x, y) => {
			arm();
			pointer = { x, y };
			setPointerInside(true);
		},
	});

	const held = () => {
		return options.toolbarOpen() || returning();
	};

	const active = () => {
		return (
			owner.owns() &&
			(held() ||
				(!typing() && (pointerInside() || pointerOnToolbar() || focusInside())))
		);
	};

	const inTopLayer = () => {
		return supportsTopLayer && !options.toolbarOpen();
	};

	const pointedOrKeyboardFocused = () => {
		return pointerInside() || pointerOnToolbar() || options.keyboardFocus();
	};

	const shown = () => {
		return active() && (!inTopLayer() || held() || pointedOrKeyboardFocused());
	};

	const overlayHides = () => {
		return overlayOpen() && !held();
	};

	createRenderEffect(
		on(options.toolbarOpen, (open) => {
			if (open) owner.claim();
		}),
	);

	createEffect(
		on(
			options.toolbarOpen,
			(open, wasOpen) => {
				if (open || !wasOpen) return;

				setReturning(true);

				const release = () => {
					return queueMicrotask(() => setReturning(false));
				};

				const timer = setTimeout(release, FOCUS_RETURN_MS);

				document.addEventListener("focusin", release, true);

				onCleanup(() => {
					clearTimeout(timer);
					document.removeEventListener("focusin", release, true);
				});
			},
			{ defer: true },
		),
	);

	createEffect(() => {
		const row = options.row();

		if (!showToolbar() || !active() || !row?.isConnected) {
			setOverlayOpen(false);

			return;
		}

		const host = bodyChildOf(row);

		const check = () => {
			return setOverlayOpen(
				overlayOutside(host) || coveredInPage(row, layer()),
			);
		};

		check();

		let frame: number | undefined;

		const recheck = () => {
			if (frame !== undefined) return;

			frame = requestAnimationFrame(() => {
				frame = undefined;

				if (row.isConnected) check();
			});
		};

		const observer = new MutationObserver((records) => {
			if (records.some((record) => !host.contains(record.target))) check();
			else if (records.some((record) => !row.contains(record.target))) {
				recheck();
			}
		});

		observer.observe(document.body, {
			childList: true,
			subtree: true,
			attributes: true,
			attributeFilter: ["open", "role"],
		});

		onCleanup(() => {
			observer.disconnect();

			if (frame !== undefined) cancelAnimationFrame(frame);
		});
	});

	createEffect(() => {
		const element = layer();

		if (!element || !showToolbar() || !shown() || mediaCoversPage()) return;

		const row = options.row();

		if (!row || !element.isConnected) return;

		const topLayer = inTopLayer();
		const clippers = clippingAncestors(row);
		let height = 0;
		let width = 0;

		const placeInTopLayer = () => {
			const rect = row.getBoundingClientRect();
			const clipTop = clipTopOf(clippers);

			height = element.offsetHeight || height;
			width = element.offsetWidth || width;

			const lifted = Math.max(rect.top + 1, clipTop + height);
			const anchor = Math.min(lifted, rect.bottom);

			const clipBottom = clipBottomOf(clippers);
			const cut = rect.top < clipTop || rect.bottom > clipBottom;

			setOutOfClip(
				cut &&
					(anchor - height * 0.75 < clipTop ||
						anchor + height * 0.25 > clipBottom),
			);

			element.style.top = `calc(max(${anchor}px, calc(var(--overlay-top, 0px) + ${height}px)) - ${height * 0.75}px)`;
			element.style.left = `${rect.right - TOOLBAR_END_INSET - width}px`;
			element.style.right = "";
		};

		const placeInRow = () => {
			const rect = row.getBoundingClientRect();
			const clipTop = clipTopOf(clippers);
			const offset = Math.max(1, clipTop - rect.top + element.offsetHeight);

			element.style.top = `${Math.min(offset, rect.height)}px`;
			element.style.left = "";
			element.style.right = "";
		};

		const place = topLayer ? placeInTopLayer : placeInRow;

		const scrolled = () => {
			if (
				pointer &&
				!containsPoint(row.getBoundingClientRect(), pointer.x, pointer.y)
			) {
				pointer = undefined;
				setPointerInside(false);
			}

			place();
		};

		if (topLayer && !element.matches(":popover-open")) element.showPopover();

		place();

		const observer = new ResizeObserver(place);

		observer.observe(row);
		observer.observe(element);

		window.addEventListener("scroll", scrolled, {
			capture: true,
			passive: true,
		});

		window.addEventListener("resize", place);

		onCleanup(() => {
			observer.disconnect();
			window.removeEventListener("scroll", scrolled, { capture: true });
			window.removeEventListener("resize", place);
			setOutOfClip(false);

			if (element.isConnected && element.matches(":popover-open")) {
				element.hidePopover();
			}
		});
	});

	const rowPointerEnter = (event: PointerEvent) => {
		arm();
		owner.claim();
		pointer = { x: event.clientX, y: event.clientY };
		setPointerInside(true);
	};

	const rowPointerMove = (event: PointerEvent) => {
		pointer = { x: event.clientX, y: event.clientY };

		if (!owner.owns()) owner.claim();
	};

	const rowPointerLeave = () => {
		pointer = undefined;
		setPointerInside(false);
	};

	const rowFocusIn = () => {
		arm();
		owner.claim();
		setFocusInside(true);
	};

	const rowFocusLeft = () => {
		setFocusInside(false);
	};

	return {
		toolbar,
		showToolbar,
		shown,
		held,
		inTopLayer,
		overlayHides,
		outOfClip,
		setLayer,
		rowPointerEnter,
		rowPointerMove,
		rowPointerLeave,
		rowFocusIn,
		rowFocusLeft,
		layerPointerEnter: () => setPointerOnToolbar(true),
		layerPointerLeave: () => setPointerOnToolbar(false),
	};
};
