import { AddIcon } from "@solar-icons/solid/bold/add";
import { CloudCrossIcon } from "@solar-icons/solid/bold/cloud-cross";
import { CompassIcon } from "@solar-icons/solid/bold/compass";
import { LockKeyholeMinimalisticIcon } from "@solar-icons/solid/bold/lock-keyhole-minimalistic";
import { RefreshIcon } from "@solar-icons/solid/bold/refresh";
import { ScreencastIcon } from "@solar-icons/solid/bold/screencast";
import { VolumeLoudIcon } from "@solar-icons/solid/bold/volume-loud";
import {
	type Accessor,
	createContext,
	createEffect,
	createSignal,
	createUniqueId,
	type JSX,
	onCleanup,
	onMount,
	Show,
	splitProps,
	useContext,
} from "solid-js";
import { cx } from "../../utils/cx";
import { createLongPress } from "../../utils/gestures";
import { useHaptics } from "../../utils/haptics";
import { createRipple } from "../../utils/ripple";
import { createSlot } from "../../utils/slot";
import { CountBadge } from "../Badge/Badge";
import { SpaceIcon } from "../Space/SpaceIcon";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import { createRailReorder, type RailReorder } from "./rail-reorder";
import {
	createRailTint,
	type RailTintLayers,
	type RailTintSource,
	railTabMask,
	railTileGeometry,
	railTintEdgeFade,
	railTintFill,
	railTintImage,
} from "./rail-tint";

const FOCUSABLE = "[data-rail-focusable]";

export type SpaceRailPlatform = "mobile" | "desktop";

export const SPACE_RAIL_METRICS = {
	mobile: {
		width: 64,
		icon: 48,
		gap: 8,
		paddingTop: 18,
		tabLeft: 6,
		tabRing: 2,
		activeInset: 0,
	},
	desktop: {
		width: 56,
		icon: 40,
		gap: 8,
		paddingTop: 0,
		tabLeft: 8,
		tabRing: 0,
		activeInset: 2,
	},
} as const;

export const SPACE_RAIL_FILLET = 11;
export const SPACE_RAIL_TAB_RADIUS = 12;
export const SPACE_RAIL_DESKTOP_FADE = 24;

const desktopEdgeMask = `linear-gradient(to bottom in oklab, #000 calc(100% - ${SPACE_RAIL_DESKTOP_FADE}px), transparent)`;

export const spaceRailDesktopEdgeFade = {
	"mask-image": desktopEdgeMask,
	"-webkit-mask-image": desktopEdgeMask,
} as const;

export const SPACE_RAIL_SETTLE_CAP_MS = 600;

const runningRailMotion = () => {
	const tab = document.querySelector<HTMLElement>(
		"[data-space-rail] [data-rail-tab]",
	);

	if (!tab || typeof tab.getAnimations !== "function") return [];

	return tab
		.getAnimations()
		.filter(
			(animation) =>
				animation.playState === "running" || animation.pending === true,
		);
};

export const afterSpaceRailMotion = (run: () => void) => {
	let state: "waiting" | "queued" | "cancelled" = "waiting";
	let cap: ReturnType<typeof setTimeout> | undefined;
	let task: ReturnType<typeof setTimeout> | undefined;
	let frame: number | undefined;

	const queue = () => {
		if (state !== "waiting") return;

		state = "queued";
		clearTimeout(cap);
		task = setTimeout(run);
	};

	const motion = runningRailMotion();

	if (motion.length === 0) {
		frame = requestAnimationFrame(() => {
			frame = undefined;
			queue();
		});
	} else {
		cap = setTimeout(queue, SPACE_RAIL_SETTLE_CAP_MS);

		void Promise.allSettled(motion.map((animation) => animation.finished)).then(
			queue,
		);
	}

	return () => {
		state = "cancelled";
		clearTimeout(cap);
		clearTimeout(task);

		if (frame !== undefined) cancelAnimationFrame(frame);
	};
};

export const spaceRailPanelClass =
	"rail-join relative rounded-tl-sheet border-t border-l border-muted bg-card";

export const spaceRailMobilePanelClass =
	"rail-join relative rounded-tl-control-sm border-t border-l border-muted bg-card in-data-flush-top:-mt-2 in-data-flush-top:rounded-none in-data-flush-top:border-t-0";

const RAIL_TAB_VARS = [
	"--rail-tab-offset",
	"--rail-tab-height",
	"--rail-tab-visible",
	"--rail-tab-duration",
	"--rail-tab-front",
	"--rail-tab-fade-duration",
	"--rail-tab-tint-a",
	"--rail-tab-tint-b",
	"--rail-tab-fill-a",
	"--rail-tab-fill-b",
	"--rail-tab-tile",
	"--rail-tab-tile-x",
	"--rail-tab-tile-y",
] as const;

const RAIL_FADE_DURATION = "calc(240ms * var(--motion-scale))";

type RailContextValue = {
	platform: Accessor<SpaceRailPlatform>;
	setActive: (element: HTMLElement | undefined, src?: string) => void;
	reorder: RailReorder;
	instructionsId: string;
};

const RailContext = createContext<RailContextValue>();

const useRail = () => {
	return useContext(RailContext);
};

export type SpaceRailProps = {
	"aria-label"?: string;
	platform?: SpaceRailPlatform;
	paddingTop?: number;
	paddingBottom?: number;
	leading?: JSX.Element;
	onCreate?: () => void;
	onDiscover?: () => void;
	onReorder?: (ids: string[]) => unknown;
	createLabel?: string;
	discoverLabel?: string;
	class?: string;
	children?: JSX.Element;
};

const moveFocus = (rail: HTMLElement, event: KeyboardEvent) => {
	if (event.altKey) return;

	const items = Array.from(rail.querySelectorAll<HTMLElement>(FOCUSABLE));
	const current = items.indexOf(document.activeElement as HTMLElement);

	if (current === -1) return;

	let next = current;

	if (event.key === "ArrowDown") next = Math.min(items.length - 1, current + 1);
	else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
	else if (event.key === "Home") next = 0;
	else if (event.key === "End") next = items.length - 1;
	else return;

	event.preventDefault();

	for (const item of items) item.tabIndex = -1;

	const target = items[next];

	if (!target) return;

	target.tabIndex = 0;
	target.focus();
};

const ActiveTab = (props: {
	platform: SpaceRailPlatform;
	active: HTMLElement | undefined;
	top: number | undefined;
	animate: boolean;
	tint: RailTintLayers;
}) => {
	const metrics = () => {
		return SPACE_RAIL_METRICS[props.platform];
	};

	const height = () => {
		return metrics().icon + metrics().tabRing * 2;
	};

	const width = () => {
		return metrics().width - metrics().tabLeft;
	};

	const shapeMask = () => {
		const mask = railTabMask(
			width(),
			height() + SPACE_RAIL_FILLET * 2,
			SPACE_RAIL_FILLET,
			SPACE_RAIL_TAB_RADIUS,
		);

		return {
			"mask-image": mask,
			"-webkit-mask-image": mask,
			"mask-size": "100% 100%",
			"-webkit-mask-size": "100% 100%",
			"mask-repeat": "no-repeat",
			"-webkit-mask-repeat": "no-repeat",
		};
	};

	const layerStyle = (tile: string | null, shown: boolean) => {
		const geometry = railTileGeometry(metrics(), SPACE_RAIL_FILLET);

		return {
			...shapeMask(),
			"background-color": railTintFill(tile),
			"background-image": railTintImage(tile),
			"background-size": `${geometry.size}px ${geometry.size}px`,
			"background-position": `${geometry.tabX}px ${geometry.tabY}px`,
			"background-repeat": "no-repeat",
			opacity: shown ? 1 : 0,
		};
	};

	const layerClass = () => {
		return cx(
			"absolute inset-0",
			props.animate &&
				"transition-opacity duration-[calc(240ms*var(--motion-scale))] ease-[cubic-bezier(0.4,0,0.2,1)] reduced-motion:transition-none",
		);
	};

	return (
		<span
			aria-hidden="true"
			data-rail-tab=""
			class={cx(
				"pointer-events-none absolute top-0 z-0 block",
				props.animate &&
					"transition-transform duration-[calc(240ms*var(--motion-scale))] ease-[cubic-bezier(0.4,0,0.2,1)] reduced-motion:transition-none",
			)}
			style={{
				left: `${metrics().tabLeft}px`,
				width: `${width()}px`,
				height: `${height()}px`,
				transform: `translate3d(0, ${(props.top ?? 0) - metrics().tabRing}px, 0)`,
				visibility:
					props.active && props.top !== undefined ? "visible" : "hidden",
			}}
		>
			<span
				data-rail-tab-paint=""
				class="absolute inset-x-0"
				style={{
					top: `-${SPACE_RAIL_FILLET}px`,
					bottom: `-${SPACE_RAIL_FILLET}px`,
				}}
			>
				<span
					data-rail-tab-layer="a"
					class={layerClass()}
					style={layerStyle(props.tint.a, props.tint.front === "a")}
				/>
				<span
					data-rail-tab-layer="b"
					class={layerClass()}
					style={layerStyle(props.tint.b, props.tint.front === "b")}
				/>
				<span
					class="absolute inset-0"
					style={{
						...shapeMask(),
						background: railTintEdgeFade(
							`${SPACE_RAIL_FILLET}px`,
							`${SPACE_RAIL_FILLET}px`,
						),
					}}
				/>
			</span>
		</span>
	);
};

export const SpaceRail = (props: SpaceRailProps) => {
	const platform = () => {
		return props.platform ?? "mobile";
	};

	const [active, setActiveElement] = createSignal<HTMLElement>();
	const [activeSrc, setActiveSrc] = createSignal<string>();
	const haptics = useHaptics();

	const setActive = (element: HTMLElement | undefined, src?: string) => {
		setActiveElement(element);
		setActiveSrc(src);
	};

	const source = () => {
		return active() ? { src: activeSrc() } : undefined;
	};

	const reorder = createRailReorder({
		enabled: () => !!props.onReorder,
		onReorder: (ids) => props.onReorder?.(ids),
		step: () =>
			SPACE_RAIL_METRICS[platform()].icon + SPACE_RAIL_METRICS[platform()].gap,
		haptics: () => haptics,
	});

	const instructionsId = createUniqueId();

	return (
		<RailContext.Provider
			value={{ platform, setActive, reorder, instructionsId }}
		>
			<RailFrame
				{...props}
				platform={platform()}
				active={active()}
				source={source()}
			/>
		</RailContext.Provider>
	);
};

const RailFrame = (
	props: SpaceRailProps & {
		platform: SpaceRailPlatform;
		active: HTMLElement | undefined;
		source: RailTintSource | undefined;
	},
) => {
	const items = createSlot(() => props.children);
	const leading = createSlot(() => props.leading);
	const context = useRail();

	const platform = () => {
		return props.platform;
	};

	const metrics = () => {
		return SPACE_RAIL_METRICS[platform()];
	};

	const active = () => {
		return props.active;
	};

	const [top, setTop] = createSignal<number>();
	const [animate, setAnimate] = createSignal(false);

	const tint = createRailTint({
		source: () => props.source,
		animate,
	});

	let rail: HTMLElement | undefined;
	let content: HTMLDivElement | undefined;
	let scroller: HTMLDivElement | undefined;
	let host: HTMLElement | undefined;

	type RailTabValues = Record<(typeof RAIL_TAB_VARS)[number], string>;

	const joinTargets = new Set<HTMLElement>();
	let written: RailTabValues | undefined;

	const applyJoin = (target: HTMLElement, values: RailTabValues) => {
		for (const name of RAIL_TAB_VARS) {
			if (target.style.getPropertyValue(name) !== values[name]) {
				target.style.setProperty(name, values[name]);
			}
		}
	};

	const collectJoins = (node: Node) => {
		if (!(node instanceof HTMLElement)) return [];

		const found = Array.from(node.querySelectorAll<HTMLElement>(".rail-join"));

		if (node.classList.contains("rail-join")) found.unshift(node);

		return found;
	};

	const registerJoins = (node: Node) => {
		for (const target of collectJoins(node)) {
			joinTargets.add(target);

			if (written) applyJoin(target, written);
		}
	};

	const writeJoin = (instant: boolean) => {
		if (!host) return;

		const value = top();
		const tabHeight = metrics().icon + metrics().tabRing * 2;

		const offset =
			(value ?? 0) - metrics().tabRing - (scroller?.scrollTop ?? 0);

		const shown = !!active() && value !== undefined && offset > -0.5;
		const layers = tint();
		const geometry = railTileGeometry(metrics(), SPACE_RAIL_FILLET);

		written = {
			"--rail-tab-offset": `${offset}px`,
			"--rail-tab-height": `${tabHeight}px`,
			"--rail-tab-visible": shown ? "1" : "0",
			"--rail-tab-duration": instant || !animate() ? "0ms" : RAIL_FADE_DURATION,
			"--rail-tab-front": layers.front === "a" ? "1" : "0",
			"--rail-tab-fade-duration": animate() ? RAIL_FADE_DURATION : "0ms",
			"--rail-tab-tint-a": railTintImage(layers.a),
			"--rail-tab-tint-b": railTintImage(layers.b),
			"--rail-tab-fill-a": railTintFill(layers.a),
			"--rail-tab-fill-b": railTintFill(layers.b),
			"--rail-tab-tile": `${geometry.size}px`,
			"--rail-tab-tile-x": `${geometry.joinX}px`,
			"--rail-tab-tile-y": `${geometry.joinY}px`,
		};

		for (const target of joinTargets) {
			if (target.isConnected) applyJoin(target, written);
			else joinTargets.delete(target);
		}
	};

	let scrollFrame: number | undefined;

	const scheduleScrollJoin = () => {
		if (scrollFrame !== undefined) return;

		scrollFrame = requestAnimationFrame(() => {
			scrollFrame = undefined;
			writeJoin(true);
		});
	};

	const measure = () => {
		const element = active();

		if (!element || !content) {
			setTop(undefined);

			return;
		}

		const id = element.dataset.railId;

		setTop(
			element.offsetTop + (id && context ? context.reorder.offset(id) : 0),
		);
	};

	createEffect(() => {
		active();
		platform();
		context?.reorder.actual();
		measure();
	});

	createEffect(() => {
		if (!context?.reorder.enabled()) context?.reorder.finishImmediately();
	});

	createEffect(() => {
		top();
		animate();
		writeJoin(false);
	});

	onMount(() => {
		if (!rail) return;

		const all = Array.from(rail.querySelectorAll<HTMLElement>(FOCUSABLE));

		if (!all.some((item) => item.tabIndex === 0)) {
			const first = all[0];

			if (first) first.tabIndex = 0;
		}

		host =
			rail.closest<HTMLElement>("[data-space-rail-host]") ??
			rail.parentElement ??
			undefined;

		if (host) registerJoins(host);

		writeJoin(true);

		const joinObserver = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) registerJoins(node);
			}
		});

		if (host) joinObserver.observe(host, { childList: true, subtree: true });

		onCleanup(() => {
			joinObserver.disconnect();

			if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame);

			for (const target of joinTargets) {
				for (const name of RAIL_TAB_VARS) target.style.removeProperty(name);
			}

			joinTargets.clear();
		});

		if (context && scroller && content) {
			context.reorder.attach({ rail, scroller, content });
		}

		const observer = new ResizeObserver(() => measure());

		if (content) observer.observe(content);

		onCleanup(() => observer.disconnect());

		const frame = requestAnimationFrame(() => setAnimate(true));

		onCleanup(() => cancelAnimationFrame(frame));
	});

	return (
		<nav
			ref={rail}
			aria-label={props["aria-label"] ?? "Spaces"}
			data-space-rail=""
			data-platform={platform()}
			onKeyDown={(event) => rail && moveFocus(rail, event)}
			class={cx("relative h-full shrink-0", props.class)}
			style={{ width: `${metrics().width}px` }}
		>
			<Show when={context?.reorder.enabled()}>
				<span id={context?.instructionsId} class="sr-only">
					To move a Space, drag it, or press Alt with the Up or Down arrow key.
					On touch, press and hold, then drag.
				</span>
				<span role="status" aria-live="assertive" class="sr-only">
					{context?.reorder.announcement()}
				</span>
			</Show>
			<div
				ref={scroller}
				onScroll={scheduleScrollJoin}
				data-rail-scroll=""
				class="absolute inset-y-0 left-0 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none] in-data-flush-top:top-5 [&::-webkit-scrollbar]:hidden"
				style={{
					width: `${metrics().width}px`,
					background:
						"linear-gradient(to bottom, var(--background) 91.784%, var(--card))",
					...(platform() === "desktop" ? spaceRailDesktopEdgeFade : {}),
				}}
			>
				<div
					ref={content}
					data-rail-content=""
					class="relative flex flex-col"
					style={{
						width: `${metrics().width}px`,
						gap: `${metrics().gap}px`,
						"padding-top": `${props.paddingTop ?? metrics().paddingTop}px`,
						"padding-bottom": `${props.paddingBottom ?? (platform() === "desktop" ? SPACE_RAIL_DESKTOP_FADE : 8)}px`,
					}}
				>
					<ActiveTab
						platform={platform()}
						active={active()}
						top={top()}
						animate={animate()}
						tint={tint()}
					/>
					<Show when={leading.has()}>
						<div class="relative flex flex-col items-center gap-2">
							{leading()}
							<span
								aria-hidden="true"
								data-rail-separator=""
								class="block h-px bg-popover"
								style={{ width: `${metrics().icon}px` }}
							/>
						</div>
					</Show>
					{items()}
					<Show when={props.onCreate}>
						<SpaceRailAction
							label={props.createLabel ?? "Create a Space"}
							icon={<AddIcon />}
							onClick={() => props.onCreate?.()}
						/>
					</Show>
					<Show when={props.onDiscover}>
						<SpaceRailAction
							label={props.discoverLabel ?? "Discover Spaces"}
							icon={<CompassIcon />}
							onClick={() => props.onDiscover?.()}
						/>
					</Show>
				</div>
			</div>
		</nav>
	);
};

const suppressedOpen = (suppressed: boolean | undefined) => {
	return suppressed ? false : undefined;
};

const RailTooltip = (props: {
	label: string;
	trigger: JSX.Element;
	suppressed?: boolean;
}) => {
	return (
		<Tooltip
			placement="right"
			disabled={props.suppressed}
			open={suppressedOpen(props.suppressed)}
		>
			{props.trigger}
			<TooltipContent>{props.label}</TooltipContent>
		</Tooltip>
	);
};

export type SpaceRailActionPopup = "dialog" | "menu" | "listbox";

export type SpaceRailActionProps = {
	label: string;
	icon: JSX.Element;
	onClick: () => void;
	ref?: HTMLButtonElement | ((element: HTMLButtonElement) => void);
	"aria-expanded"?: boolean;
	"aria-haspopup"?: SpaceRailActionPopup;
	"aria-controls"?: string;
	badge?: JSX.Element;
	badgeLabel?: string;
};

export const SpaceRailAction = (props: SpaceRailActionProps) => {
	const rail = useRail();
	const ripple = createRipple();
	const badge = createSlot(() => props.badge);
	const badgeLabelId = createUniqueId();

	const size = () => {
		return SPACE_RAIL_METRICS[rail?.platform() ?? "mobile"].icon;
	};

	return (
		<div class="relative flex shrink-0 justify-center" data-rail-action="">
			<span
				class="relative flex shrink-0"
				style={{ width: `${size()}px`, height: `${size()}px` }}
			>
				<RailTooltip
					label={props.label}
					suppressed={props["aria-expanded"] === true}
					trigger={
						<TooltipTrigger
							ref={(element: HTMLButtonElement) => {
								ripple(element);

								if (typeof props.ref === "function") props.ref(element);
							}}
							type="button"
							tabIndex={-1}
							data-rail-focusable=""
							aria-label={props.label}
							aria-expanded={props["aria-expanded"]}
							aria-haspopup={props["aria-haspopup"]}
							aria-controls={props["aria-controls"]}
							aria-describedby={props.badgeLabel ? badgeLabelId : undefined}
							onClick={props.onClick}
							class="ripple relative flex size-full shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-muted p-0 text-foreground outline-none hover:bg-accent focus-ring-inset [&>svg]:size-6"
						>
							{props.icon}
						</TooltipTrigger>
					}
				/>
				<Show when={badge.has()}>
					<span
						aria-hidden="true"
						data-rail-action-badge=""
						class="pointer-events-none absolute -right-1 -bottom-1 flex"
					>
						{badge()}
					</span>
				</Show>
			</span>
			<Show when={props.badgeLabel}>
				<span id={badgeLabelId} class="sr-only">
					{props.badgeLabel}
				</span>
			</Show>
		</div>
	);
};

export type SpaceRailVoice = "voice" | "screen";

export type SpaceRailItemProps = {
	id?: string;
	name: string;
	iconSrc?: string;
	active?: boolean;
	unread?: boolean;
	mentions?: number;
	locked?: "waiting" | "moving";
	unavailable?: boolean;
	attention?: boolean;
	voice?: SpaceRailVoice;
	onSelect?: () => void;
	onMenu?: (event: Event) => void;
	class?: string;
};

export const railPillHeight = (state: {
	active?: boolean;
	unread?: boolean;
}) => {
	return state.active ? 0 : state.unread ? 8 : 0;
};

const itemLabel = (props: SpaceRailItemProps) => {
	const parts = [props.name];

	if (props.locked === "moving") parts.push("moving to Spaces");
	else if (props.locked) parts.push("not on Spaces yet");
	else if (props.unavailable) parts.push("can't be reached right now");

	if (props.unavailable && !props.locked) return parts.join(", ");
	if (props.attention) parts.push("needs your attention");

	if (props.mentions && props.mentions > 0) {
		parts.push(
			`${props.mentions} ${props.mentions === 1 ? "mention" : "mentions"}`,
		);
	} else if (props.unread) parts.push("unread");

	if (!props.locked) {
		if (props.voice === "screen") parts.push("someone is sharing their screen");
		else if (props.voice) parts.push("people in voice");
	}

	return parts.join(", ");
};

export const SpaceRailItem = (props: SpaceRailItemProps) => {
	const [local] = splitProps(props, ["class"]);
	const rail = useRail();
	const ripple = createRipple();

	const platform = () => {
		return rail?.platform() ?? "mobile";
	};

	const size = () => {
		return SPACE_RAIL_METRICS[platform()].icon;
	};

	const inset = () => {
		return props.active ? SPACE_RAIL_METRICS[platform()].activeInset : 0;
	};

	const sortable = () => {
		return !!props.id && !!rail?.reorder.enabled();
	};

	const lifted = () => {
		return !!props.id && rail?.reorder.lifted() === props.id;
	};

	const shift = () => {
		return props.id && rail ? rail.reorder.offset(props.id) : 0;
	};

	let item: HTMLDivElement | undefined;

	createEffect(() => {
		if (props.active) rail?.setActive(item, props.iconSrc);
	});

	onCleanup(() => {
		if (props.active) rail?.setActive(undefined);
	});

	return (
		<div
			ref={(element) => {
				item = element;

				createLongPress(element, {
					enabled: () => !!props.onMenu && !sortable(),
					onLongPress: (event) => props.onMenu?.(event),
				});

				const id = props.id;

				if (id && rail) rail.reorder.register(id, element, () => props.name);
			}}
			data-rail-item=""
			data-rail-id={props.id}
			data-lifted={lifted() || undefined}
			data-state={props.active ? "active" : props.unread ? "unread" : "read"}
			onPointerDown={(event) => {
				const id = props.id;

				if (!id || !item || !sortable()) return;

				rail?.reorder.press(
					event,
					id,
					item,
					props.onMenu ? (press) => props.onMenu?.(press) : undefined,
				);
			}}
			class={cx(
				"relative z-10 flex shrink-0 justify-center",
				sortable() && "select-none [-webkit-touch-callout:none]",
				lifted() && "opacity-0",
				local.class,
			)}
			style={{
				height: `${size()}px`,
				transform: shift() ? `translate3d(0, ${shift()}px, 0)` : undefined,
				transition: sortable() ? rail?.reorder.transition() : undefined,
			}}
		>
			<span
				aria-hidden="true"
				data-rail-pill=""
				class={cx(
					"absolute top-1/2 left-0 w-1 -translate-y-1/2 rounded-r-full bg-foreground",
					"transition-[height] duration-[calc(240ms*var(--motion-scale))] ease-[cubic-bezier(0.4,0,0.2,1)]",
					"reduced-motion:transition-none",
				)}
				style={{ height: `${railPillHeight(props)}px` }}
			/>
			<RailTooltip
				label={props.name}
				suppressed={!!rail?.reorder.lifted()}
				trigger={
					<TooltipTrigger
						ref={ripple}
						type="button"
						tabIndex={props.active ? 0 : -1}
						data-rail-focusable=""
						data-media-play-host=""
						aria-current={props.active ? "page" : undefined}
						aria-describedby={sortable() ? rail?.instructionsId : undefined}
						aria-keyshortcuts={
							sortable() ? "Alt+ArrowUp Alt+ArrowDown" : undefined
						}
						onKeyDown={(event: KeyboardEvent) => {
							const id = props.id;

							if (id && sortable()) rail?.reorder.keyMove(event, id);
						}}
						onClick={() => props.onSelect?.()}
						onContextMenu={(event: MouseEvent) => {
							if (!props.onMenu) return;

							event.preventDefault();
							props.onMenu(event);
						}}
						class={cx(
							"group ripple relative flex shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent outline-none",
							"transition-[padding] duration-[calc(240ms*var(--motion-scale))] ease-[cubic-bezier(0.4,0,0.2,1)] reduced-motion:transition-none",
							"focus-ring-inset",
						)}
						style={{
							width: `${size()}px`,
							height: `${size()}px`,
							padding: `${inset()}px`,
						}}
					>
						<span
							data-rail-icon=""
							class={cx(
								"relative block size-full overflow-hidden rounded-control",
								(props.locked || props.unavailable) && "opacity-60",
							)}
						>
							<SpaceIcon
								name={props.name}
								src={props.iconSrc}
								size={48}
								class={cx(
									"size-full rounded-control",
									platform() === "desktop" && "text-sm",
								)}
							/>
							<span
								aria-hidden="true"
								class="absolute inset-0 bg-white/0 group-hover:bg-white/8 light:group-hover:bg-black/8"
							/>
						</span>
						<span class="sr-only">{itemLabel(props)}</span>
						<Show when={props.locked}>
							{(locked) => (
								<span
									aria-hidden="true"
									data-rail-locked={locked()}
									class="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground shadow-[0_0_0_3px_var(--background)] [&_svg]:size-3"
								>
									<Show
										when={locked() === "moving"}
										fallback={<LockKeyholeMinimalisticIcon />}
									>
										<RefreshIcon />
									</Show>
								</span>
							)}
						</Show>
						<Show when={props.unavailable && !props.locked}>
							<span
								aria-hidden="true"
								data-rail-unavailable=""
								class="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground shadow-[0_0_0_3px_var(--background)] [&_svg]:size-3"
							>
								<CloudCrossIcon />
							</span>
						</Show>
						<Show when={!props.locked && !props.unavailable && props.voice}>
							{(activity) => (
								<span
									aria-hidden="true"
									data-rail-voice={activity()}
									class="absolute top-0 -right-1 flex size-5 items-center justify-center rounded-full bg-muted text-foreground shadow-[0_0_0_3px_var(--background)] [&_svg]:size-3"
								>
									<Show
										when={activity() === "screen"}
										fallback={<VolumeLoudIcon />}
									>
										<ScreencastIcon />
									</Show>
								</span>
							)}
						</Show>
						<Show when={props.attention && !props.locked && !props.unavailable}>
							<span
								aria-hidden="true"
								data-rail-attention=""
								class="absolute -right-1 -bottom-1 flex size-5 items-center justify-center rounded-full bg-warning font-extrabold text-[11px] text-background leading-none shadow-[0_0_0_3px_var(--background)]"
							>
								!
							</span>
						</Show>
						<Show
							when={
								!props.attention &&
								!props.unavailable &&
								props.mentions &&
								props.mentions > 0
							}
						>
							<CountBadge
								aria-hidden="true"
								data-rail-mentions=""
								count={props.mentions ?? 0}
								class="absolute -right-1 -bottom-1 shadow-[0_0_0_3px_var(--background)]"
							/>
						</Show>
					</TooltipTrigger>
				}
			/>
		</div>
	);
};
