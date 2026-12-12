import {
	type Accessor,
	createContext,
	createSignal,
	For,
	type JSX,
	Show,
	splitProps,
	useContext,
} from "solid-js";
import { cx } from "../../utils/cx";
import { createLongPress } from "../../utils/gestures";
import { useHaptics } from "../../utils/haptics";
import { createRipple } from "../../utils/ripple";
import { createSlot } from "../../utils/slot";
import { SideBacking } from "../IconButton/SideBacking";

export type TabBarBadge = "dot";

export type TabBarItemData = {
	value: string;
	label: string;
	icon: JSX.Element;
	badge?: TabBarBadge;
	badgeLabel?: string;
};

export type TabBarVariant = "bar" | "side";

type TabBarContextValue = {
	value: Accessor<string | undefined>;
	select: (value: string) => void;
	variant: Accessor<TabBarVariant>;
};

const TabBarContext = createContext<TabBarContextValue>();

const useTabBar = () => {
	const context = useContext(TabBarContext);

	if (!context) throw new Error("TabBarItem must be used inside a TabBar");

	return context;
};

export type TabBarProps = Omit<
	JSX.HTMLAttributes<HTMLElement>,
	"onChange" | "children"
> & {
	label?: string;
	value?: string;
	defaultValue?: string;
	onChange?: (value: string) => void;
	onReselect?: (value: string) => void;
	variant?: TabBarVariant;
	items?: TabBarItemData[];
	children?: JSX.Element;
};

export const TabBar = (props: TabBarProps) => {
	const [local, rest] = splitProps(props, [
		"label",
		"value",
		"defaultValue",
		"onChange",
		"onReselect",
		"variant",
		"items",
		"children",
		"class",
	]);

	const haptics = useHaptics();
	const [uncontrolled, setUncontrolled] = createSignal(local.defaultValue);

	const value = () => {
		return local.value !== undefined ? local.value : uncontrolled();
	};

	const variant = () => {
		return local.variant ?? "bar";
	};

	const select = (next: string) => {
		if (next === value()) {
			local.onReselect?.(next);

			return;
		}

		haptics.selection();
		setUncontrolled(next);
		local.onChange?.(next);
	};

	return (
		<TabBarContext.Provider value={{ value, select, variant }}>
			<div
				data-tab-bar-container=""
				data-variant={variant()}
				class={cx(
					variant() === "side"
						? "pointer-events-none fixed right-[calc(var(--side-column-center,22px)-22px)] bottom-[calc(var(--safe-area-bottom,0px)+70px)] z-40 w-11"
						: "pointer-events-none fixed inset-x-0 bottom-0 z-40 bg-linear-to-b from-transparent to-background px-safe-even-offset-2 pt-4 pb-safe-offset-2 nav-buttons:bg-[linear-gradient(to_bottom,transparent,var(--color-background)_calc(100%-var(--safe-area-bottom,0px)))]",
					local.class,
				)}
			>
				<nav
					{...rest}
					aria-label={local.label ?? "Main"}
					class={
						variant() === "side"
							? "pointer-events-auto flex flex-col gap-2"
							: "pointer-events-auto flex h-[50px] gap-1 rounded-[calc(var(--radius-control)+3px)] border border-border bg-popover p-[3px] shadow-[0_4px_4px_var(--shadow-color)]"
					}
				>
					<Show when={local.items} fallback={local.children}>
						{(items) => (
							<For each={items()}>
								{(item) => (
									<TabBarItem
										value={item.value}
										label={item.label}
										icon={item.icon}
										badge={item.badge}
										badgeLabel={item.badgeLabel}
									/>
								)}
							</For>
						)}
					</Show>
				</nav>
			</div>
		</TabBarContext.Provider>
	);
};

export type TabBarItemProps = Omit<
	JSX.ButtonHTMLAttributes<HTMLButtonElement>,
	"value" | "children"
> &
	TabBarItemData;

export const TabBarItem = (props: TabBarItemProps) => {
	const [local, rest] = splitProps(props, [
		"value",
		"label",
		"icon",
		"badge",
		"badgeLabel",
		"class",
		"onClick",
		"ref",
	]);

	const tabBar = useTabBar();
	const icon = createSlot(() => local.icon);

	const side = () => {
		return tabBar.variant() === "side";
	};

	const active = () => {
		return tabBar.value() === local.value;
	};

	const ripple = createRipple({ disabled: () => rest.disabled });
	const haptics = useHaptics();
	const [peeking, setPeeking] = createSignal(false);

	const endPeek = () => {
		setPeeking(false);
	};

	const ref = (element: HTMLButtonElement) => {
		ripple(element);

		createLongPress(element, {
			enabled: side,
			onLongPress: () => {
				haptics.selection();
				setPeeking(true);
			},
		});

		element.addEventListener("pointerup", endPeek);
		element.addEventListener("pointercancel", endPeek);
		element.addEventListener("lostpointercapture", endPeek);

		const forwarded = local.ref;

		if (typeof forwarded === "function") forwarded(element);
	};

	const onClick: JSX.EventHandler<HTMLButtonElement, MouseEvent> = (event) => {
		const handler = local.onClick;

		if (typeof handler === "function") handler(event);
		else if (handler) handler[0](handler[1], event);

		if (!event.defaultPrevented) tabBar.select(local.value);
	};

	const button = (
		<button
			type="button"
			{...rest}
			ref={ref}
			onClick={onClick}
			aria-current={active() ? "page" : undefined}
			data-active={active() || undefined}
			data-icon-host=""
			class={cx(
				"focus-ring-inset ripple flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center rounded-control p-1 text-muted-foreground",
				side() && "size-11 flex-none rounded-full",
				"touch-manipulation select-none data-active:text-foreground",
				"[transition:color_calc(var(--duration-color)*var(--motion-scale))_var(--ease-out-quick)]",
				"disabled:cursor-not-allowed disabled:opacity-50",
				local.class,
			)}
		>
			<Show when={side()}>
				<SideBacking class="z-[-1]" />
			</Show>
			<span
				aria-hidden="true"
				data-tab-bar-pill=""
				class={cx(
					"absolute inset-0 z-[-1] rounded-[inherit] bg-muted",
					"[transition:opacity_calc(var(--duration-color)*var(--motion-scale))_var(--ease-out-quick)]",
					active() ? "opacity-100" : "opacity-0",
				)}
			/>
			<span data-ripple-layer="" aria-hidden="true" />
			<span
				class={cx(
					"relative flex items-center justify-center",
					side() ? "size-6 [&_svg]:size-6" : "size-5 [&_svg]:size-5",
				)}
			>
				{icon()}
				<Show when={local.badge === "dot"}>
					<span
						aria-hidden="true"
						data-tab-bar-badge="dot"
						class={cx(
							"absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2",
							side() ? "ring-background" : "ring-popover",
						)}
					/>
				</Show>
			</span>
			<span
				class={cx(
					"relative truncate text-xs leading-none font-semibold",
					side() && "sr-only",
				)}
			>
				{local.label}
			</span>
			<Show when={local.badge === "dot"}>
				<span class="sr-only">{`, ${local.badgeLabel ?? "new activity"}`}</span>
			</Show>
		</button>
	);

	if (!side()) return button;

	return (
		<span class="relative flex">
			{button}
			<Show when={peeking()}>
				<span
					aria-hidden="true"
					data-tab-bar-peek=""
					class={cx(
						"pointer-events-none absolute top-1/2 right-full mr-2 -translate-y-1/2 rounded-control-xs border bg-popover px-2 py-1 text-xs font-semibold whitespace-nowrap text-foreground",
						"[border-color:color-mix(in_srgb,var(--foreground)_8%,var(--popover))] drop-shadow-[0_4px_6px_var(--shadow-color)]",
					)}
				>
					{local.label}
				</span>
			</Show>
		</span>
	);
};
