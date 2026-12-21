import {
	createEffect,
	createSignal,
	on,
	onCleanup,
	onMount,
	Show,
	untrack,
} from "solid-js";
import { Portal } from "solid-js/web";
import { cx } from "../../utils/cx";
import { isEditableElement } from "../../utils/keyboard-dismiss";
import { animateSpring, type SpringHandle, springs } from "../../utils/motion";
import {
	KEYBOARD_PANEL_ATTRIBUTE,
	SHELL_KEYBOARD_INSET_VAR,
} from "../../utils/safe-area";
import {
	type EmojiPick,
	EmojiPicker,
	type EmojiPickerProps,
} from "../EmojiPicker/EmojiPicker";
import { EmojiPickerPopover } from "../EmojiPicker/EmojiPickerPopover";
import {
	type Gif,
	GifPicker,
	type GifPickerProps,
} from "../GifPicker/GifPicker";
import { GifPickerPopover } from "../GifPicker/GifPickerPopover";
import type { PopoverPlacement } from "../Popover/Popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../Tabs/Tabs";
import { bindGridDrag, bindHandleDrag } from "./panel-drag";

export type MediaPickerKind = "emoji" | "gif";

type EmojiOptions = Omit<
	EmojiPickerProps,
	"platform" | "onPick" | "autofocus" | "searchRef"
>;

type GifOptions = Omit<GifPickerProps, "platform" | "onPick" | "autofocus">;

export const MEDIA_PANEL_SEARCH_STRIP = 184;

const EXPANDED_GAP = 8;
const CLOSE_PULL_PX = 72;
const FLING_VELOCITY = 0.5;
const PROJECTION_MS = 160;
const MAX_PULL_RATIO = 0.6;

export type MediaPickerPanelProps = {
	open: boolean;
	height: number;
	tab: MediaPickerKind;
	onTabChange: (tab: MediaPickerKind) => void;
	expanded: boolean;
	onExpandedChange: (expanded: boolean) => void;
	emoji: EmojiOptions;
	gif: GifOptions;
	gifs?: boolean;
	onEmoji: (pick: EmojiPick, event: MouseEvent) => void;
	onGif: (gif: Gif, event: MouseEvent) => void;
	onClose?: () => void;
	onOutsideFocus?: () => void;
	onSearchingChange?: (searching: boolean) => void;
	class?: string;
};

export const MediaPickerPanel = (props: MediaPickerPanelProps) => {
	let panel: HTMLElement | undefined;
	let handle: HTMLButtonElement | undefined;
	let topProbe: HTMLDivElement | undefined;
	let spring: SpringHandle | undefined;
	let dragFrom = 0;
	let releaseVelocity = 0;
	let dismissing = false;
	const [searching, setSearching] = createSignal(false);
	const [rise, setRise] = createSignal(0);
	const [dragging, setDragging] = createSignal(false);

	const height = () => {
		return Math.round(props.height);
	};

	const maxRise = () => {
		const top = topProbe?.getBoundingClientRect().top ?? 0;

		return Math.max(0, window.innerHeight - top - EXPANDED_GAP - height());
	};

	const settle = (velocity = 0) => {
		spring?.stop();

		spring = animateSpring({
			from: rise(),
			to: props.expanded ? maxRise() : 0,
			config: springs.sheet,
			velocity: velocity * 1000,
			onUpdate: setRise,
		});
	};

	const setExpanded = (next: boolean, velocity = 0) => {
		if (next === props.expanded) {
			settle(velocity);

			return;
		}

		releaseVelocity = velocity;
		props.onExpandedChange(next);
	};

	createEffect(
		on(
			() => props.expanded,
			() => {
				if (untrack(dragging)) return;

				const velocity = releaseVelocity;

				releaseVelocity = 0;
				settle(velocity);
			},
			{ defer: true },
		),
	);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (open) return;

				spring?.stop();
				setDragging(false);
				setRise(0);
			},
		),
	);

	createEffect(
		on(searching, (active) => props.onSearchingChange?.(active), {
			defer: true,
		}),
	);

	createEffect(
		on(searching, (active) => {
			if (active && untrack(() => props.expanded)) {
				props.onExpandedChange(false);
			}
		}),
	);

	const drag = {
		enabled: () => props.open && !searching(),
		canPullGrid: (scroller: HTMLElement) => scroller.scrollTop <= 0,
		onStart: () => {
			spring?.stop();
			dragFrom = rise();
			setDragging(true);
		},
		onMove: (delta: number) => {
			const next = dragFrom + delta;
			const floor = -height() * MAX_PULL_RATIO;

			setRise(Math.min(Math.max(next, floor), maxRise()));
		},
		onEnd: (velocity: number) => {
			setDragging(false);

			const current = rise();
			const pulledShut = current < -CLOSE_PULL_PX;
			const flungShut = current <= 0 && velocity < -FLING_VELOCITY;

			if (pulledShut || flungShut) {
				props.onClose?.();

				return;
			}

			const projected = current + velocity * PROJECTION_MS;

			setExpanded(projected > maxRise() / 2, velocity);
		},
	};

	const dismissSearch = () => {
		const active = document.activeElement;

		if (active instanceof HTMLElement && panel?.contains(active)) active.blur();
	};

	const handleDrag = {
		...drag,
		enabled: () => props.open,
		onStart: () => {
			dismissing = searching();

			if (dismissing) {
				dismissSearch();

				return;
			}

			drag.onStart();
		},
		onMove: (delta: number) => {
			if (!dismissing) drag.onMove(delta);
		},
		onEnd: (velocity: number) => {
			if (!dismissing) drag.onEnd(velocity);
		},
	};

	const handleLabel = () => {
		if (searching()) return "Hide keyboard";

		return props.expanded ? "Shrink picker" : "Expand picker";
	};

	const handleExpanded = () => {
		return searching() ? undefined : props.expanded;
	};

	const onHandleClick = () => {
		if (searching()) {
			dismissSearch();

			return;
		}

		setExpanded(!props.expanded);
	};

	onMount(() => {
		if (!panel || !handle) return;

		const unbindHandle = bindHandleDrag(handle, handleDrag);
		const unbindGrid = bindGridDrag(panel, drag);

		onCleanup(() => {
			unbindHandle();
			unbindGrid();
		});
	});

	onCleanup(() => spring?.stop());

	const onDocumentFocus = (event: FocusEvent) => {
		const target = event.target;

		if (!props.open || !isEditableElement(target)) return;
		if (panel?.contains(target)) return;

		props.onOutsideFocus?.();
	};

	document.addEventListener("focusin", onDocumentFocus);
	onCleanup(() => document.removeEventListener("focusin", onDocumentFocus));

	return (
		<Portal>
			<div
				ref={topProbe}
				aria-hidden="true"
				class="pointer-events-none invisible fixed top-[var(--overlay-top,0px)] h-0 w-0"
			/>
			<Show when={props.open && rise() > 0}>
				<div
					data-media-picker-scrim=""
					aria-hidden="true"
					onClick={() => setExpanded(false)}
					style={{ opacity: Math.min(1, rise() / Math.max(1, maxRise())) }}
					class="fixed inset-0 z-40 bg-overlay"
				/>
			</Show>
			<section
				ref={panel}
				data-media-picker-panel=""
				{...{ [KEYBOARD_PANEL_ATTRIBUTE]: "" }}
				data-open={props.open || undefined}
				data-searching={searching() || undefined}
				data-expanded={props.expanded || undefined}
				aria-label="Emoji and GIF picker"
				inert={!props.open || undefined}
				onFocusIn={(event) => {
					if (isEditableElement(event.target)) setSearching(true);
				}}
				onFocusOut={(event) => {
					if (!isEditableElement(event.target)) return;

					const next = event.relatedTarget;

					if (isEditableElement(next) && panel?.contains(next)) return;

					setSearching(false);
				}}
				onKeyDown={(event) => {
					if (event.key !== "Escape" || event.defaultPrevented) return;

					event.preventDefault();

					if (props.expanded) props.onExpandedChange(false);
					else props.onClose?.();
				}}
				style={{
					height: `${Math.max(0, height() + rise())}px`,
					translate: `0 calc(${height()}px - var(${SHELL_KEYBOARD_INSET_VAR}, ${height()}px))`,
				}}
				class={cx(
					"fixed inset-x-0 bottom-0 z-40 flex flex-col border-t border-border bg-popover in-data-side-column:[--safe-area-right:0px]",
					"px-safe-offset-3 pb-[env(safe-area-inset-bottom,0px)]",
					props.class,
				)}
			>
				<button
					ref={handle}
					type="button"
					data-sheet-handle=""
					aria-label={handleLabel()}
					aria-expanded={handleExpanded()}
					onMouseDown={(event) => {
						if (searching()) event.preventDefault();
					}}
					onClick={onHandleClick}
					class="-mx-3 flex h-4 shrink-0 cursor-grab touch-none items-center justify-center outline-none focus-ring"
				>
					<span class="h-1 w-9 rounded-full bg-border" />
				</button>
				<Tabs
					value={props.tab}
					onChange={(value) => props.onTabChange(value as MediaPickerKind)}
					class="min-h-0 flex-1 gap-2"
				>
					<Show when={props.gifs !== false}>
						<TabsList aria-label="Picker" class={cx(searching() && "hidden")}>
							<TabsTrigger value="emoji" class="flex-1 justify-center">
								Emoji
							</TabsTrigger>
							<TabsTrigger value="gif" class="flex-1 justify-center">
								GIFs
							</TabsTrigger>
						</TabsList>
					</Show>
					<TabsContent value="emoji">
						<EmojiPicker
							{...props.emoji}
							platform="mobile"
							class="h-auto min-h-0 flex-1"
							onPick={(pick, event) => props.onEmoji(pick, event)}
						/>
					</TabsContent>
					<Show when={props.gifs !== false}>
						<TabsContent value="gif">
							<GifPicker
								{...props.gif}
								platform="mobile"
								class="h-auto min-h-0 flex-1"
								onPick={(gif, event) => props.onGif(gif, event)}
							/>
						</TabsContent>
					</Show>
				</Tabs>
			</section>
		</Portal>
	);
};

export type MediaPickersProps = {
	platform?: "mobile" | "desktop";
	open: MediaPickerKind | null;
	onOpenChange: (open: MediaPickerKind | null) => void;
	anchorElement?: HTMLElement;
	placement?: PopoverPlacement;
	emoji: EmojiOptions;
	gif: GifOptions;
	gifs?: boolean;
	onEmoji: (pick: EmojiPick, event: MouseEvent) => void;
	onGif: (gif: Gif, event: MouseEvent) => void;
	panelHeight?: number;
	panelMounted?: boolean;
	panelExpanded?: boolean;
	onPanelExpandedChange?: (expanded: boolean) => void;
	onPanelClose?: () => void;
	onOutsideFocus?: () => void;
	onSearchingChange?: (searching: boolean) => void;
};

const DEFAULT_PANEL_HEIGHT = 320;

export const MediaPickers = (props: MediaPickersProps) => {
	let lastTab: MediaPickerKind = "emoji";
	const [ownExpanded, setOwnExpanded] = createSignal(false);

	const expanded = () => {
		return props.panelExpanded ?? ownExpanded();
	};

	const setExpanded = (next: boolean) => {
		setOwnExpanded(next);
		props.onPanelExpandedChange?.(next);
	};

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (open === null) setOwnExpanded(false);
			},
		),
	);

	const gifs = () => {
		return props.gifs !== false;
	};

	const tab = () => {
		if (props.open) lastTab = props.open;
		if (!gifs()) lastTab = "emoji";

		return lastTab;
	};

	return (
		<Show
			when={(props.platform ?? "desktop") === "desktop"}
			fallback={
				<Show when={props.panelMounted ?? props.open !== null}>
					<MediaPickerPanel
						open={props.open !== null}
						height={props.panelHeight ?? DEFAULT_PANEL_HEIGHT}
						tab={tab()}
						onTabChange={(next) => props.onOpenChange(next)}
						expanded={expanded()}
						onExpandedChange={setExpanded}
						emoji={props.emoji}
						gif={props.gif}
						gifs={gifs()}
						onEmoji={props.onEmoji}
						onGif={props.onGif}
						onClose={() => {
							if (props.onPanelClose) props.onPanelClose();
							else props.onOpenChange(null);
						}}
						onOutsideFocus={() => {
							if (props.onOutsideFocus) props.onOutsideFocus();
							else props.onOpenChange(null);
						}}
						onSearchingChange={props.onSearchingChange}
					/>
				</Show>
			}
		>
			<EmojiPickerPopover
				{...props.emoji}
				open={props.open === "emoji"}
				onOpenChange={(open) => props.onOpenChange(open ? "emoji" : null)}
				anchorElement={props.anchorElement}
				placement={props.placement}
				onPick={props.onEmoji}
			/>
			<Show when={gifs()}>
				<GifPickerPopover
					{...props.gif}
					open={props.open === "gif"}
					onOpenChange={(open) => props.onOpenChange(open ? "gif" : null)}
					anchorElement={props.anchorElement}
					placement={props.placement}
					onPick={props.onGif}
				/>
			</Show>
		</Show>
	);
};
