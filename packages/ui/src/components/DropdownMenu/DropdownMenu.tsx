import { DropdownMenu as KobalteDropdownMenu } from "@kobalte/core/dropdown-menu";
import { AltArrowRightIcon } from "@solar-icons/solid/linear/alt-arrow-right";
import { CheckIcon } from "@solar-icons/solid/linear/check";
import {
	createEffect,
	createSignal,
	For,
	Index,
	type JSX,
	Match,
	on,
	onCleanup,
	Show,
	Switch,
	type ValidComponent,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { cx } from "../../utils/cx";
import { motionScale } from "../../utils/motion";
import {
	isInsideNestedLayer,
	revealLayer,
	topLayerAttrs,
} from "../../utils/nested-layers";
import { usePopperOverflowPadding } from "../../utils/safe-area";
import { trackActiveMenu, trackOpenOverlay } from "../ContextMenu/active-menu";
import {
	MenuItem,
	type MenuItemTone,
	MenuSeparator,
	menuContentClass,
	menuItemClass,
	menuItemToneClass,
} from "../ContextMenu/Menu";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import {
	DestructiveRow,
	ListGroup,
	RadioRow,
	RadioRowGroup,
	ToggleRow,
} from "../List/List";
import { ActionRow } from "../MessageActions/MessageActionsDrawer";
import { Slider } from "../Slider/Slider";

export type DropdownMenuPlatform = "mobile" | "desktop";

export type DropdownMenuPlacement =
	| "top"
	| "top-start"
	| "top-end"
	| "bottom"
	| "bottom-start"
	| "bottom-end"
	| "left"
	| "left-start"
	| "right"
	| "right-start";

export type DropdownMenuItemEntry = {
	kind?: "item";
	label: string;
	icon?: JSX.Element;
	tone?: MenuItemTone;
	disabled?: boolean;
	hint?: string;
	badge?: number;
	badgeLabel?: string;
	onSelect?: () => void;
};

export type DropdownMenuCheckboxEntry = {
	kind: "checkbox";
	label: string;
	icon?: JSX.Element;
	checked: boolean;
	onChange: (checked: boolean) => void;
	disabled?: boolean;
};

export type DropdownMenuRadioOption = {
	value: string;
	label: string;
	description?: string;
	icon?: JSX.Element;
	disabled?: boolean;
};

export type DropdownMenuRadioEntry = {
	kind: "radio";
	label?: string;
	value?: string;
	closeOnSelect?: boolean;
	onChange: (value: string) => void;
	options: DropdownMenuRadioOption[];
};

export type DropdownMenuSubmenuEntry = {
	kind: "submenu";
	label: string;
	icon?: JSX.Element;
	disabled?: boolean;
	items: DropdownMenuEntry[];
};

export type DropdownMenuSliderEntry = {
	kind: "slider";
	label: string;
	value: number;
	min?: number;
	max?: number;
	step?: number;
	defaultValue?: number;
	formatValue?: (value: number) => string;
	disabled?: boolean;
	onChange: (value: number) => void;
};

export type DropdownMenuSeparatorEntry = { kind: "separator" };
export type DropdownMenuLabelEntry = { kind: "label"; label: string };

export type DropdownMenuEntry =
	| DropdownMenuItemEntry
	| DropdownMenuCheckboxEntry
	| DropdownMenuRadioEntry
	| DropdownMenuSubmenuEntry
	| DropdownMenuSliderEntry
	| DropdownMenuSeparatorEntry
	| DropdownMenuLabelEntry;

type GroupedEntry =
	| DropdownMenuItemEntry
	| DropdownMenuCheckboxEntry
	| DropdownMenuSubmenuEntry
	| DropdownMenuSliderEntry;

type MenuGroup =
	| { kind: "group"; label?: string; entries: GroupedEntry[] }
	| { kind: "radio"; entry: DropdownMenuRadioEntry };

export const groupMenuEntries = (entries: DropdownMenuEntry[]): MenuGroup[] => {
	const groups: MenuGroup[] = [];

	let current:
		| { kind: "group"; label?: string; entries: GroupedEntry[] }
		| undefined;

	const flush = () => {
		if (current && current.entries.length > 0) groups.push(current);

		current = undefined;
	};

	for (const entry of entries) {
		switch (entry.kind) {
			case "separator":
				flush();

				break;
			case "label":
				flush();
				current = { kind: "group", label: entry.label, entries: [] };

				break;
			case "radio":
				flush();
				groups.push({ kind: "radio", entry });

				break;
			default:
				if (!current) current = { kind: "group", entries: [] };

				current.entries.push(entry);
		}
	}

	flush();

	return groups;
};

const flattenSubmenus = (entries: DropdownMenuEntry[]): DropdownMenuEntry[] => {
	return entries.flatMap((entry) =>
		entry.kind === "submenu"
			? [
					{ kind: "separator" } as const,
					{ kind: "label", label: entry.label } as const,
					...flattenSubmenus(
						entry.disabled
							? entry.items.map((item) =>
									item.kind === undefined || item.kind === "item"
										? { ...item, disabled: true }
										: item,
								)
							: entry.items,
					),
					{ kind: "separator" } as const,
				]
			: [entry],
	);
};

const indicatorClass =
	"ml-auto flex size-4 shrink-0 items-center justify-center text-primary-highlight [&>svg]:size-4";

const groupLabelClass =
	"flex h-7 items-center px-2 text-xs font-semibold text-muted-foreground";

const stopMenuKeys = (event: KeyboardEvent) => {
	if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
};

const MenuSlider = (props: {
	entry: DropdownMenuSliderEntry;
	class?: string;
}) => {
	return (
		<div
			data-menu-slider=""
			class={props.class}
			onKeyDown={stopMenuKeys}
			onPointerDown={(event) => event.stopPropagation()}
		>
			<Slider
				label={props.entry.label}
				showValue
				formatValue={props.entry.formatValue}
				minValue={props.entry.min ?? 0}
				maxValue={props.entry.max ?? 100}
				step={props.entry.step ?? 1}
				defaultValue={
					props.entry.defaultValue === undefined
						? undefined
						: [props.entry.defaultValue]
				}
				value={[props.entry.value]}
				disabled={props.entry.disabled}
				onChange={(values) => props.entry.onChange(values[0] ?? 0)}
			/>
		</div>
	);
};

const DesktopEntry = (props: { entry: GroupedEntry }) => {
	return (
		<Switch>
			<Match when={props.entry.kind === "slider" && props.entry}>
				{(entry) => (
					<MenuSlider
						entry={entry() as DropdownMenuSliderEntry}
						class="w-full min-w-56 px-2 py-1.5"
					/>
				)}
			</Match>
			<Match when={props.entry.kind === "checkbox" && props.entry}>
				{(entry) => (
					<KobalteDropdownMenu.CheckboxItem
						checked={(entry() as DropdownMenuCheckboxEntry).checked}
						onChange={(entry() as DropdownMenuCheckboxEntry).onChange}
						disabled={entry().disabled}
						closeOnSelect={false}
						class={cx(menuItemClass, menuItemToneClass.default)}
					>
						<Show when={(entry() as DropdownMenuCheckboxEntry).icon}>
							{(icon) => (
								<span
									aria-hidden="true"
									class="flex size-5 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5"
								>
									{icon()}
								</span>
							)}
						</Show>
						<span class="min-w-0 flex-1 truncate">{entry().label}</span>
						<KobalteDropdownMenu.ItemIndicator class={indicatorClass}>
							<CheckIcon />
						</KobalteDropdownMenu.ItemIndicator>
					</KobalteDropdownMenu.CheckboxItem>
				)}
			</Match>
			<Match when={props.entry.kind === "submenu" && props.entry}>
				{(entry) => (
					<DesktopSubmenu entry={entry() as DropdownMenuSubmenuEntry} />
				)}
			</Match>
			<Match
				when={
					props.entry.kind !== "checkbox" &&
					props.entry.kind !== "submenu" &&
					props.entry.kind !== "slider"
				}
			>
				<MenuItem
					label={props.entry.label}
					icon={(props.entry as DropdownMenuItemEntry).icon}
					tone={(props.entry as DropdownMenuItemEntry).tone}
					disabled={props.entry.disabled}
					hint={(props.entry as DropdownMenuItemEntry).hint}
					badge={(props.entry as DropdownMenuItemEntry).badge}
					badgeLabel={(props.entry as DropdownMenuItemEntry).badgeLabel}
					onSelect={(props.entry as DropdownMenuItemEntry).onSelect}
				/>
			</Match>
		</Switch>
	);
};

export const MenuEntryGroups = (props: { entries: DropdownMenuEntry[] }) => {
	const groups = () => {
		return groupMenuEntries(props.entries);
	};

	return (
		<Index each={groups()}>
			{(group, index) => (
				<>
					<Show when={index > 0}>
						<MenuSeparator />
					</Show>
					<Switch>
						<Match when={group().kind === "radio" && group()}>
							{(radio) => {
								const entry = () => {
									return (
										radio() as { kind: "radio"; entry: DropdownMenuRadioEntry }
									).entry;
								};

								return (
									<KobalteDropdownMenu.RadioGroup
										value={entry().value}
										onChange={entry().onChange}
										class="flex flex-col"
									>
										<Show when={entry().label}>
											<KobalteDropdownMenu.GroupLabel
												as="div"
												class={groupLabelClass}
											>
												{entry().label}
											</KobalteDropdownMenu.GroupLabel>
										</Show>
										<For each={entry().options}>
											{(option) => (
												<KobalteDropdownMenu.RadioItem
													value={option.value}
													disabled={option.disabled}
													closeOnSelect={entry().closeOnSelect ?? true}
													class={cx(
														menuItemClass,
														menuItemToneClass.default,
														option.description && "h-auto min-h-8 py-1.5",
													)}
												>
													<Show when={option.icon}>
														<span
															aria-hidden="true"
															class="flex size-5 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5"
														>
															{option.icon}
														</span>
													</Show>
													<span class="flex min-w-0 flex-1 flex-col">
														<span class="truncate">{option.label}</span>
														<Show when={option.description}>
															<span class="text-xs font-medium text-pretty text-muted-foreground">
																{option.description}
															</span>
														</Show>
													</span>
													<KobalteDropdownMenu.ItemIndicator
														class={indicatorClass}
													>
														<CheckIcon />
													</KobalteDropdownMenu.ItemIndicator>
												</KobalteDropdownMenu.RadioItem>
											)}
										</For>
									</KobalteDropdownMenu.RadioGroup>
								);
							}}
						</Match>
						<Match when={group().kind === "group" && group()}>
							{(plain) => {
								const value = () => {
									return plain() as {
										kind: "group";
										label?: string;
										entries: GroupedEntry[];
									};
								};

								return (
									<KobalteDropdownMenu.Group class="flex flex-col">
										<Show when={value().label}>
											<KobalteDropdownMenu.GroupLabel
												as="div"
												class={groupLabelClass}
											>
												{value().label}
											</KobalteDropdownMenu.GroupLabel>
										</Show>
										<Index each={value().entries}>
											{(entry) => <DesktopEntry entry={entry()} />}
										</Index>
									</KobalteDropdownMenu.Group>
								);
							}}
						</Match>
					</Switch>
				</>
			)}
		</Index>
	);
};

const SUBMENU_HOVER_CLOSE_MS = 300;

const DesktopSubmenu = (props: { entry: DropdownMenuSubmenuEntry }) => {
	const overflowPadding = usePopperOverflowPadding();
	const [open, setOpen] = createSignal(false);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	const cancelClose = () => {
		clearTimeout(closeTimer);
	};

	const scheduleClose = (event: PointerEvent) => {
		if (event.pointerType !== "mouse") return;

		cancelClose();
		closeTimer = setTimeout(() => setOpen(false), SUBMENU_HOVER_CLOSE_MS);
	};

	onCleanup(cancelClose);

	return (
		<KobalteDropdownMenu.Sub
			open={open()}
			onOpenChange={setOpen}
			overflowPadding={overflowPadding()}
			gutter={4}
			shift={-5}
		>
			<KobalteDropdownMenu.SubTrigger
				disabled={props.entry.disabled}
				onPointerEnter={cancelClose}
				onPointerLeave={scheduleClose}
				class={cx(
					menuItemClass,
					menuItemToneClass.default,
					"data-expanded:bg-popover-highlight",
				)}
			>
				<Show when={props.entry.icon}>
					<span
						aria-hidden="true"
						class="flex size-5 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-5"
					>
						{props.entry.icon}
					</span>
				</Show>
				<span class="min-w-0 flex-1 truncate">{props.entry.label}</span>
				<AltArrowRightIcon
					aria-hidden="true"
					class="size-4 shrink-0 text-muted-foreground"
				/>
			</KobalteDropdownMenu.SubTrigger>
			<KobalteDropdownMenu.Portal>
				<KobalteDropdownMenu.SubContent
					{...topLayerAttrs}
					ref={revealLayer}
					onPointerEnter={cancelClose}
					onPointerLeave={scheduleClose}
					class={cx(
						menuContentClass,
						"max-h-(--kb-popper-content-available-height) overflow-y-auto",
					)}
				>
					<MenuEntryGroups entries={props.entry.items} />
				</KobalteDropdownMenu.SubContent>
			</KobalteDropdownMenu.Portal>
		</KobalteDropdownMenu.Sub>
	);
};

const MobileGroups = (props: {
	entries: DropdownMenuEntry[];
	close: () => void;
}) => {
	const groups = () => {
		return groupMenuEntries(flattenSubmenus(props.entries));
	};

	const run = (handler?: () => void) => {
		return () => {
			props.close();
			handler?.();
		};
	};

	return (
		<For each={groups()}>
			{(group) => (
				<Switch>
					<Match when={group.kind === "radio" && group}>
						{(radio) => {
							const entry = () => {
								return (
									radio() as { kind: "radio"; entry: DropdownMenuRadioEntry }
								).entry;
							};

							return (
								<RadioRowGroup
									label={entry().label}
									aria-label={entry().label}
									value={entry().value}
									onChange={(value) => {
										entry().onChange(value);
										setTimeout(props.close, 120 * motionScale());
									}}
								>
									<For each={entry().options}>
										{(option) => (
											<RadioRow
												value={option.value}
												title={option.label}
												description={option.description}
												icon={option.icon}
												disabled={option.disabled}
											/>
										)}
									</For>
								</RadioRowGroup>
							);
						}}
					</Match>
					<Match when={group.kind === "group" && group}>
						{(plain) => {
							const value = () => {
								return plain() as {
									kind: "group";
									label?: string;
									entries: GroupedEntry[];
								};
							};

							return (
								<ListGroup label={value().label}>
									<For each={value().entries}>
										{(entry) => (
											<Switch>
												<Match when={entry.kind === "slider" && entry}>
													{(slider) => (
														<MenuSlider
															entry={slider() as DropdownMenuSliderEntry}
															class="px-4 py-3"
														/>
													)}
												</Match>
												<Match when={entry.kind === "checkbox" && entry}>
													{(checkbox) => {
														const value = () => {
															return checkbox() as DropdownMenuCheckboxEntry;
														};

														return (
															<ToggleRow
																title={value().label}
																icon={value().icon}
																checked={value().checked}
																onChange={value().onChange}
																disabled={value().disabled}
															/>
														);
													}}
												</Match>
												<Match
													when={
														(entry as DropdownMenuItemEntry).tone ===
														"destructive"
													}
												>
													<DestructiveRow
														label={entry.label}
														icon={(entry as DropdownMenuItemEntry).icon}
														disabled={entry.disabled}
														onClick={run(
															(entry as DropdownMenuItemEntry).onSelect,
														)}
													/>
												</Match>
												<Match
													when={
														entry.kind !== "checkbox" && entry.kind !== "slider"
													}
												>
													<ActionRow
														label={entry.label}
														icon={(entry as DropdownMenuItemEntry).icon}
														disabled={entry.disabled}
														badge={(entry as DropdownMenuItemEntry).badge}
														badgeLabel={
															(entry as DropdownMenuItemEntry).badgeLabel
														}
														onClick={run(
															(entry as DropdownMenuItemEntry).onSelect,
														)}
													/>
												</Match>
											</Switch>
										)}
									</For>
								</ListGroup>
							);
						}}
					</Match>
				</Switch>
			)}
		</For>
	);
};

export type DropdownMenuProps = {
	platform?: DropdownMenuPlatform;
	items?: DropdownMenuEntry[];
	menu?: JSX.Element;
	notice?: (close: () => void) => JSX.Element;
	label: string;
	title?: JSX.Element;
	trigger?: JSX.Element;
	triggerAs?: ValidComponent;
	triggerProps?: Record<string, unknown>;
	triggerClass?: string;
	open?: boolean;
	defaultOpen?: boolean;
	onOpenChange?: (open: boolean) => void;
	placement?: DropdownMenuPlacement;
	contentClass?: string;
	submenu?: boolean;
	gutter?: number;
};

const HOVER_CLOSE_MS = 150;

export const DropdownMenu = (props: DropdownMenuProps) => {
	const [internalOpen, setInternalOpen] = createSignal(
		props.defaultOpen ?? false,
	);

	const open = () => {
		return props.open ?? internalOpen();
	};

	let keepOpen = false;

	const setOpen = (next: boolean) => {
		if (!next && keepOpen) {
			keepOpen = false;

			return;
		}

		setInternalOpen(next);
		props.onOpenChange?.(next);
	};

	if (!props.submenu) trackActiveMenu(open, () => setOpen(false));
	if (!props.submenu) trackOpenOverlay(open, () => setOpen(false));

	const overflowPadding = usePopperOverflowPadding();

	const mobile = () => {
		return props.platform === "mobile";
	};

	let content: HTMLElement | undefined;
	let trigger: HTMLElement | undefined;
	let closeTimer: ReturnType<typeof setTimeout> | undefined;
	let openedByHover = false;

	const cancelClose = () => {
		clearTimeout(closeTimer);
		closeTimer = undefined;
	};

	const hoverOpen = (event: PointerEvent) => {
		if (!props.submenu || event.pointerType !== "mouse") return;

		cancelClose();

		if (open()) return;

		openedByHover = true;
		setOpen(true);
	};

	const hoverLeave = (event: PointerEvent) => {
		if (!props.submenu || event.pointerType !== "mouse" || !open()) return;

		cancelClose();

		closeTimer = setTimeout(() => {
			closeTimer = undefined;

			if (content?.contains(document.activeElement) && !openedByHover) return;

			setOpen(false);
		}, HOVER_CLOSE_MS);
	};

	onCleanup(cancelClose);

	const focusFirstItem = (attempt = 0) => {
		requestAnimationFrame(() => {
			const item = content?.isConnected
				? content.querySelector<HTMLElement>(
						'[role^="menuitem"]:not([data-disabled])',
					)
				: undefined;

			if (item && document.activeElement !== item) item.focus();
			if (attempt < 4 && open()) focusFirstItem(attempt + 1);
		});
	};

	const sideKeys = props.placement?.startsWith("left")
		? { open: "ArrowLeft", close: "ArrowRight" }
		: { open: "ArrowRight", close: "ArrowLeft" };

	createEffect(() => {
		if (!open() || mobile() || props.submenu) return;

		const dismissInsideLayer = (event: PointerEvent) => {
			const target = event.target;

			if (!(target instanceof Element) || !isInsideNestedLayer(target)) return;
			if (target.closest('[role="menu"]') || trigger?.contains(target)) return;

			setOpen(false);
		};

		document.addEventListener("pointerdown", dismissInsideLayer, true);

		onCleanup(() =>
			document.removeEventListener("pointerdown", dismissInsideLayer, true),
		);
	});

	createEffect(
		on(
			mobile,
			() => {
				if (open()) setOpen(false);
			},
			{ defer: true },
		),
	);

	return (
		<Show
			when={mobile()}
			fallback={
				<KobalteDropdownMenu
					modal={false}
					open={open()}
					onOpenChange={setOpen}
					placement={props.placement ?? "bottom-end"}
					gutter={props.gutter ?? 6}
					overflowPadding={overflowPadding()}
				>
					<KobalteDropdownMenu.Trigger
						as={props.triggerAs ?? "button"}
						type={props.triggerAs ? undefined : "button"}
						aria-label={props.triggerAs ? undefined : props.label}
						class={props.triggerClass}
						{...props.triggerProps}
						onPointerEnter={hoverOpen}
						onPointerLeave={hoverLeave}
						ref={(element: HTMLElement) => {
							trigger = element;

							if (!props.submenu) return;

							const onKey = (event: KeyboardEvent) => {
								if (event.key !== sideKeys.open) return;

								event.preventDefault();
								event.stopPropagation();
								openedByHover = false;
								setOpen(true);
								focusFirstItem();
							};

							element.addEventListener("keydown", onKey, true);

							onCleanup(() =>
								element.removeEventListener("keydown", onKey, true),
							);
						}}
						onPointerDown={(event: PointerEvent) => {
							if (props.submenu && open() && event.pointerType !== "touch") {
								keepOpen = true;

								queueMicrotask(() => {
									keepOpen = false;
								});
							}

							openedByHover = false;
						}}
					>
						{props.trigger}
					</KobalteDropdownMenu.Trigger>
					<KobalteDropdownMenu.Portal>
						<KobalteDropdownMenu.Content
							{...topLayerAttrs}
							ref={(element: HTMLElement) => {
								content = element;
								revealLayer(element);
							}}
							data-submenu={props.submenu ? "" : undefined}
							onPointerEnter={(event: PointerEvent) => {
								if (event.pointerType === "mouse") cancelClose();
							}}
							onPointerLeave={hoverLeave}
							onOpenAutoFocus={(event: Event) => {
								if (props.submenu && openedByHover) event.preventDefault();
							}}
							onKeyDown={(event: KeyboardEvent) => {
								if (!props.submenu || event.key !== sideKeys.close) return;

								event.preventDefault();
								setOpen(false);
							}}
							aria-label={props.label}
							class={cx(
								menuContentClass,
								"max-h-(--kb-popper-content-available-height) origin-(--kb-menu-content-transform-origin) overflow-y-auto",
								"data-closed:animate-[ui-fade-out_calc(var(--duration-exit)*var(--motion-scale))_var(--ease-exit)_both]",
								props.contentClass,
							)}
						>
							<Show when={props.notice}>
								{(notice) => (
									<div data-menu-notice="" class="p-1">
										{notice()(() => setOpen(false))}
									</div>
								)}
							</Show>
							<Show
								when={props.menu}
								fallback={<MenuEntryGroups entries={props.items ?? []} />}
							>
								{props.menu}
							</Show>
						</KobalteDropdownMenu.Content>
					</KobalteDropdownMenu.Portal>
				</KobalteDropdownMenu>
			}
		>
			<Dynamic
				component={props.triggerAs ?? "button"}
				type={props.triggerAs ? undefined : "button"}
				aria-label={props.triggerAs ? undefined : props.label}
				aria-haspopup="dialog"
				aria-expanded={open()}
				class={props.triggerClass}
				{...props.triggerProps}
				onClick={() => setOpen(true)}
			>
				{props.trigger}
			</Dynamic>
			<Drawer open={open()} onOpenChange={setOpen}>
				<DrawerContent title={props.title} aria-label={props.label}>
					<Show when={props.notice}>
						{(notice) => (
							<div data-menu-notice="">{notice()(() => setOpen(false))}</div>
						)}
					</Show>
					<MobileGroups
						entries={props.items ?? []}
						close={() => setOpen(false)}
					/>
				</DrawerContent>
			</Drawer>
		</Show>
	);
};

export type MenuDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	label: string;
	title?: JSX.Element;
	items: DropdownMenuEntry[];
};

export const MenuDrawer = (props: MenuDrawerProps) => {
	trackActiveMenu(
		() => props.open,
		() => props.onOpenChange(false),
	);

	return (
		<Drawer open={props.open} onOpenChange={props.onOpenChange}>
			<DrawerContent title={props.title} aria-label={props.label}>
				<MobileGroups
					entries={props.items}
					close={() => props.onOpenChange(false)}
				/>
			</DrawerContent>
		</Drawer>
	);
};
