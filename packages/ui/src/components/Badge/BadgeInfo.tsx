import { createSignal, type JSX, onMount, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { Popover, PopoverAnchor, PopoverContent } from "../Popover/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";

export type BadgeInfoProps = {
	name: string;
	description?: string;
	label?: string;
	class?: string;
	children: JSX.Element;
};

type ArmedBy = "hover" | "focus" | "press";

const isTouchPointer = (pointerType: string | undefined) => {
	return pointerType === "touch" || pointerType === "pen";
};

const BadgeInfoBody = (props: { name: string; description?: string }) => {
	return (
		<span class="flex flex-col gap-0.5 text-left">
			<span class="text-xs font-bold text-foreground">{props.name}</span>
			<Show when={props.description}>
				<span class="text-xs font-medium text-muted-foreground">
					{props.description}
				</span>
			</Show>
		</span>
	);
};

const triggerClass = (extra?: string) => {
	return cx(
		"inline-flex shrink-0 cursor-default rounded-badge outline-none focus-ring",
		extra,
	);
};

export const BadgeInfo = (props: BadgeInfoProps) => {
	const [armed, setArmed] = createSignal(false);
	const [drawerOpen, setDrawerOpen] = createSignal(false);
	let armedBy: ArmedBy = "hover";
	let pointerType: string | undefined;

	const arm = (by: ArmedBy) => {
		armedBy = by;
		setArmed(true);
	};

	const onPointerEnter = (event: PointerEvent) => {
		if (event.pointerType === "mouse") arm("hover");
	};

	const onFocus = (event: FocusEvent) => {
		const target = event.currentTarget;

		if (!(target instanceof HTMLElement) || !target.matches(":focus-visible")) {
			return;
		}

		arm("focus");
	};

	const onPointerDown = (event: PointerEvent) => {
		pointerType = event.pointerType;
	};

	const onClick = (event: MouseEvent) => {
		event.stopPropagation();

		const fromTouch = isTouchPointer(pointerType);

		pointerType = undefined;

		if (fromTouch) {
			setDrawerOpen(true);

			return;
		}

		arm("press");
	};

	return (
		<>
			<Show
				when={armed()}
				fallback={
					<span class="inline-flex shrink-0">
						<button
							type="button"
							data-badge-info=""
							aria-label={props.label}
							aria-expanded={drawerOpen()}
							class={triggerClass(props.class)}
							onPointerEnter={onPointerEnter}
							onPointerDown={onPointerDown}
							onFocus={onFocus}
							onClick={onClick}
						>
							{props.children}
						</button>
					</span>
				}
			>
				<ArmedBadgeInfo
					{...props}
					armedBy={armedBy}
					drawerOpen={drawerOpen()}
					onTouchPress={() => setDrawerOpen(true)}
				/>
			</Show>
			<Drawer open={drawerOpen()} onOpenChange={setDrawerOpen}>
				<DrawerContent
					aria-label={props.name}
					title={props.name}
					description={props.description}
				/>
			</Drawer>
		</>
	);
};

const ArmedBadgeInfo = (
	props: BadgeInfoProps & {
		armedBy: ArmedBy;
		drawerOpen: boolean;
		onTouchPress: () => void;
	},
) => {
	const [popoverOpen, setPopoverOpen] = createSignal(props.armedBy === "press");
	let trigger: HTMLButtonElement | undefined;
	let pointerType: string | undefined;
	let closedByTriggerPress = false;

	const onPointerDown = (event: PointerEvent) => {
		pointerType = event.pointerType;
		closedByTriggerPress = popoverOpen();
	};

	const onClick = (event: MouseEvent) => {
		event.stopPropagation();

		const fromMouse = pointerType === "mouse" && event.detail > 0;
		const fromTouch = isTouchPointer(pointerType);

		pointerType = undefined;

		if (fromMouse) return;

		if (fromTouch) {
			closedByTriggerPress = false;
			setPopoverOpen(false);
			props.onTouchPress();

			return;
		}

		if (closedByTriggerPress) {
			closedByTriggerPress = false;
			setPopoverOpen(false);

			return;
		}

		setPopoverOpen((open) => !open);
	};

	onMount(() => {
		if (props.armedBy === "focus") trigger?.focus();

		if (props.armedBy === "hover") {
			trigger?.dispatchEvent(
				new PointerEvent("pointerenter", {
					pointerType: "mouse",
				}),
			);
		}
	});

	return (
		<Popover
			open={popoverOpen()}
			onOpenChange={setPopoverOpen}
			placement="top"
			gutter={6}
		>
			<PopoverAnchor as="span" class="inline-flex shrink-0">
				<Tooltip disabled={popoverOpen()} placement="top">
					<TooltipTrigger
						as="button"
						ref={(element: HTMLButtonElement) => {
							trigger = element;
						}}
						type="button"
						data-badge-info=""
						aria-label={props.label}
						aria-expanded={popoverOpen() || props.drawerOpen}
						class={triggerClass(props.class)}
						onPointerDown={onPointerDown}
						onClick={onClick}
					>
						{props.children}
					</TooltipTrigger>
					<TooltipContent class="px-2.5 py-1.5">
						<BadgeInfoBody name={props.name} description={props.description} />
					</TooltipContent>
				</Tooltip>
			</PopoverAnchor>
			<PopoverContent
				aria-label={props.name}
				class="w-fit max-w-64 rounded-control px-3 py-2"
			>
				<BadgeInfoBody name={props.name} description={props.description} />
			</PopoverContent>
		</Popover>
	);
};
