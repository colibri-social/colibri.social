import { Popover as KobaltePopover } from "@kobalte/core/popover";
import { type JSX, Show, splitProps } from "solid-js";
import { createAnchorToggle } from "../../utils/anchor-toggle";
import { cx } from "../../utils/cx";
import { createLiveAnchor } from "../../utils/live-anchor";
import { revealLayer, topLayerAttrs } from "../../utils/nested-layers";
import { usePopperOverflowPadding } from "../../utils/safe-area";
import { trackOpenOverlay } from "../ContextMenu/active-menu";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import type { PopoverPlacement } from "../Popover/Popover";
import {
	type EmojiPick,
	EmojiPicker,
	type EmojiPickerPlatform,
	type EmojiPickerProps,
} from "./EmojiPicker";

export type AnchoredPickerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	platform?: EmojiPickerPlatform;
	anchor?: JSX.Element;
	anchorElement?: HTMLElement;
	anchorOffset?: { x: number; y: number };
	placement?: PopoverPlacement;
	label?: string;
	returnFocusTo?: () => HTMLElement | undefined;
};

const FOCUSABLE = "button, [href], input, [tabindex]:not([tabindex='-1'])";

export const popoverSurface = [
	"modal-motion z-50 flex max-h-(--anchored-max-height) max-w-[calc(100vw-32px-var(--safe-area-left,0px)-var(--safe-area-right,0px))] flex-col rounded-surface border border-border",
	"[--anchored-max-height:min(calc(100dvh-32px),var(--kb-popper-content-available-height,100dvh))]",
	"bg-popover p-2 text-foreground shadow-overlay outline-none",
	"origin-(--kb-popover-content-transform-origin)",
];

export const AnchoredPicker = (
	props: AnchoredPickerProps & {
		class?: string;
		focusOnEscape?: (anchor: HTMLElement | undefined) => boolean;
		children: JSX.Element;
	},
) => {
	const overflowPadding = usePopperOverflowPadding(16);
	let wrapper: HTMLSpanElement | undefined;

	const desktopOpen = () => {
		return props.open && (props.platform ?? "desktop") === "desktop";
	};

	trackOpenOverlay(desktopOpen, () => props.onOpenChange(false));

	const live = createLiveAnchor({
		element: () => {
			return (
				props.anchorElement ??
				(wrapper?.childElementCount ? wrapper : undefined)
			);
		},
		active: desktopOpen,
		onLost: () => props.onOpenChange(false),
	});

	const anchorElement = live.anchor;

	const toggleFromAnchor = createAnchorToggle({
		anchor: anchorElement,
		open: desktopOpen,
		close: () => props.onOpenChange(false),
	});

	let focusRestored = false;

	const returnFocus = (event: Event) => {
		event.preventDefault();

		if (focusRestored) {
			focusRestored = false;

			return;
		}

		const target = props.returnFocusTo?.();

		if (target) {
			target.focus();

			return;
		}

		const anchor = anchorElement();

		if (!anchor) return;

		const focusable = anchor.matches(FOCUSABLE)
			? anchor
			: anchor.querySelector<HTMLElement>(FOCUSABLE);

		focusable?.focus();
	};

	return (
		<Show
			when={(props.platform ?? "desktop") === "desktop"}
			fallback={
				<>
					{props.anchor}
					<Drawer
						open={props.open}
						onOpenChange={props.onOpenChange}
						initialFocus="content"
					>
						<DrawerContent aria-label={props.label}>
							{props.children}
						</DrawerContent>
					</Drawer>
				</>
			}
		>
			<KobaltePopover
				open={props.open}
				onOpenChange={props.onOpenChange}
				placement={props.placement ?? "top-end"}
				gutter={8}
				overflowPadding={overflowPadding()}
				anchorRef={anchorElement}
				getAnchorRect={(element) => {
					const rect = live.rect(element);
					const offset = props.anchorOffset;

					return rect && offset
						? new DOMRect(rect.x + offset.x, rect.y + offset.y, 0, 0)
						: rect;
				}}
			>
				<Show when={!props.anchorElement}>
					<span ref={wrapper} class="inline-flex">
						{props.anchor}
					</span>
				</Show>
				<KobaltePopover.Portal>
					<KobaltePopover.Content
						{...topLayerAttrs}
						ref={revealLayer}
						aria-label={props.label}
						onInteractOutside={toggleFromAnchor}
						onEscapeKeyDown={() => {
							focusRestored = props.focusOnEscape?.(anchorElement()) ?? false;
						}}
						onCloseAutoFocus={returnFocus}
						class={cx(popoverSurface, props.class)}
					>
						{props.children}
					</KobaltePopover.Content>
				</KobaltePopover.Portal>
			</KobaltePopover>
		</Show>
	);
};

export type EmojiPickerPopoverProps = Omit<EmojiPickerProps, "platform"> &
	AnchoredPickerProps & {
		closeOnPick?: boolean;
	};

export const EmojiPickerPopover = (props: EmojiPickerPopoverProps) => {
	const [anchored, picker] = splitProps(props, [
		"open",
		"onOpenChange",
		"platform",
		"anchor",
		"anchorElement",
		"anchorOffset",
		"placement",
		"label",
		"returnFocusTo",
		"closeOnPick",
		"onPick",
	]);

	const onPick = (pick: EmojiPick, event: MouseEvent) => {
		anchored.onPick(pick, event);

		if (anchored.closeOnPick === false || event.shiftKey) return;

		anchored.onOpenChange(false);
	};

	return (
		<AnchoredPicker
			open={anchored.open}
			onOpenChange={anchored.onOpenChange}
			platform={anchored.platform}
			anchor={anchored.anchor}
			anchorElement={anchored.anchorElement}
			anchorOffset={anchored.anchorOffset}
			placement={anchored.placement}
			returnFocusTo={anchored.returnFocusTo}
			label={anchored.label ?? "Emoji picker"}
			class="w-[396px]"
		>
			<EmojiPicker
				{...picker}
				platform={anchored.platform}
				autofocus
				onPick={onPick}
			/>
		</AnchoredPicker>
	);
};
