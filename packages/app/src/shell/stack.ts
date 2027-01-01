import {
	motionScale,
	prefersReducedMotion,
	setSyncedAnimationsPaused,
	useHaptics,
} from "@colibri-social/ui";
import {
	batch,
	createContext,
	createEffect,
	createSignal,
	on,
	onCleanup,
	untrack,
	useContext,
} from "solid-js";
import { setPaneMotion } from "../data/interaction-idle";
import { registerSystemBack } from "../native/system-back";
import { foldCrease, sideColumn } from "./display-geometry";
import { bindPan, type PanDirection } from "./gesture/pan";
import { projectedTarget } from "./gesture/projection";
import { bandedValue } from "./gesture/rubber-band";
import { bindSheetDrag } from "./gesture/sheet-drag";
import {
	isAtRest,
	paneSpring,
	type SpringState,
	stepSpring,
} from "./gesture/spring";
import {
	browserHistory,
	createHistorySync,
	type HistoryPort,
} from "./history-sync";
import {
	conversationStart,
	isSheetLayer,
	type Layer,
	layerPath,
	parsePath,
	type Root,
	type Route,
	routeRoot,
	sameLayer,
} from "./layers";
import { createLeaveGuard } from "./leave-guard";
import { fillPaneSurface } from "./pane-surface";
import { createFormerPaths, retargetLayers, type ThreadHome } from "./retarget";
import { paintSideBacking } from "./side-actions";
import { slideSplitPanes } from "./split-slide";

const SCRIM_OPACITY = 0.42;
const MAX_FRAME_SECONDS = 1 / 30;
const REDUCED_FADE_MS = 160;

type Frame = {
	frame: HTMLElement;
	scrim?: HTMLElement;
	edge?: HTMLElement;
};

export type PopGuard = {
	depth: number;
	blocked: () => boolean;
	onBlocked: () => void;
};

export type SetRootOptions = { force?: boolean };

export type StackOptions = {
	history?: HistoryPort;
	initialPath?: string;
	forward: (top: Layer | undefined, root: Root) => Layer | undefined;
	canForward?: (top: Layer | undefined) => boolean;
};

const clamp01 = (value: number) => {
	return Math.min(1, Math.max(0, value));
};

const PARKED_CLEARANCE_PX = 1;

const SPLIT_MIN_WIDTH = 720;

const SPLIT_BASE_WIDTH = 360;

const BASE_ORIGIN_MS = 1000;

const SPLIT_VARS = {
	base: {
		"--safe-area-right": "0px",
		"--header-corner-inset-right": "0px",
	},
	pane: {
		"--safe-area-left": "0px",
		"--header-corner-inset-left": "0px",
	},
};

const setVars = (style: CSSStyleDeclaration, vars: Record<string, string>) => {
	for (const [name, value] of Object.entries(vars)) {
		style.setProperty(name, value);
	}
};

const clearVars = (
	style: CSSStyleDeclaration,
	vars: Record<string, string>,
) => {
	for (const name of Object.keys(vars)) style.removeProperty(name);
};

const inBase = (node: EventTarget | null) => {
	return node instanceof Element && !!node.closest('[data-pane-index="0"]');
};

const reducedMotion = () => {
	return prefersReducedMotion() || !(motionScale() > 0);
};

const boxSize = (node: HTMLElement) => {
	const box = node.getBoundingClientRect();

	return { width: box.width, height: box.height };
};

export const createStack = (options: StackOptions) => {
	const haptics = useHaptics();
	const port = options.history ?? browserHistory();
	const initial = parsePath(options.initialPath ?? port.path());

	const [root, setRootSignal] = createSignal<Root>(initial.root);
	const [mounted, setMounted] = createSignal<Layer[]>(initial.layers);
	const [activeDepth, setActiveDepth] = createSignal(initial.layers.length);
	const [moving, setMoving] = createSignal(false);
	const [split, setSplit] = createSignal(false);

	const splitColumns = () => {
		const crease = foldCrease();

		if (!crease) {
			return { baseWidth: SPLIT_BASE_WIDTH, paneLeft: SPLIT_BASE_WIDTH };
		}

		return { baseWidth: crease.start, paneLeft: crease.end };
	};

	let depth = initial.layers.length;
	let target = depth;
	let velocity = 0;
	let frameRequest = 0;
	let pushRequest = 0;
	let lastTime = 0;
	let held = false;
	let width = typeof window === "undefined" ? 400 : window.innerWidth;
	let height = typeof window === "undefined" ? 800 : window.innerHeight;
	let sheetAxis: "x" | "y" = "y";
	let gesture: { start: number; min: number; max: number } | undefined;
	let lastProjected: number | undefined;
	let element: HTMLElement | undefined;
	let basePressAt = Number.NEGATIVE_INFINITY;

	const frames = new Map<number, Frame>();
	const staleLayers = new WeakSet<Layer>();
	const formerPaths = createFormerPaths();
	let popGuard: PopGuard | undefined;

	const leave = createLeaveGuard(() => target);

	const blocksPop = (next: number, retry: () => void) => {
		return untrack(() => {
			if (leave.bypassing()) return false;

			if (popGuard && next < popGuard.depth && popGuard.blocked()) {
				popGuard.onBlocked();

				return true;
			}

			return leave.holds(next, retry);
		});
	};

	const setPopGuard = (guard: PopGuard) => {
		popGuard = guard;

		return () => {
			if (popGuard === guard) popGuard = undefined;
		};
	};

	const committed = (): Route => {
		return {
			root: root(),
			layers: mounted().slice(0, target),
		};
	};

	const history = createHistorySync({
		port,
		route: committed,
		stacksOverTab: (next) => next.tab === "settings",
		onExternal: (navigation) => {
			if (blocksPop(navigation.depth, () => popTo(navigation.depth))) {
				history.sync();

				return;
			}

			const current = mounted();

			setRootSignal(routeRoot(navigation.route) ?? root());

			const mountedThere = current[navigation.depth - 1];

			if (
				navigation.depth > 0 &&
				mountedThere &&
				(layerPath(mountedThere) === navigation.path ||
					formerPaths.take(mountedThere, navigation.path))
			) {
				animateTo(navigation.depth);

				return;
			}

			const isPrefix = navigation.route.layers.every((layer, index) =>
				sameLayer(layer, current[index]),
			);

			if (!isPrefix) {
				setMounted(
					navigation.route.layers.map((layer, index) => {
						const kept = current[index];

						return kept && sameLayer(layer, kept) ? kept : layer;
					}),
				);

				jump(navigation.depth);

				return;
			}

			animateTo(navigation.depth);
		},
	});

	const paneWidth = () => {
		return split() ? Math.max(0, width - splitColumns().paneLeft) : width;
	};

	let shownColumns: ReturnType<typeof splitColumns> | undefined;
	let heldBaseWidth = 0;

	const slideColumns = (
		from: ReturnType<typeof splitColumns>,
		to: ReturnType<typeof splitColumns>,
	) => {
		if (from.paneLeft === to.paneLeft && from.baseWidth === to.baseWidth) {
			return;
		}

		const panes = [...frames.entries()]
			.filter(([index, entry]) => index > 0 && entry.frame.style.left !== "")
			.flatMap(([, entry]) =>
				entry.scrim ? [entry.frame, entry.scrim] : [entry.frame],
			);

		const empty = element?.querySelector<HTMLElement>("[data-split-empty]");

		if (empty) panes.push(empty);

		heldBaseWidth = to.baseWidth < from.baseWidth ? from.baseWidth : 0;

		void slideSplitPanes(panes, from.paneLeft - to.paneLeft).then((done) => {
			if (!done) return;

			heldBaseWidth = 0;
			render();
		});
	};

	createEffect(() => {
		const next = splitColumns();
		const previous = shownColumns;

		shownColumns = next;

		if (!element) return;

		if (previous && untrack(split)) slideColumns(previous, next);

		render();
	});

	createEffect(on(sideColumn, () => render(), { defer: true }));

	createEffect(() => setPaneMotion(moving()));

	onCleanup(() => setPaneMotion(false));

	const themeObserver = new MutationObserver(() => render());

	themeObserver.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ["data-theme"],
	});

	onCleanup(() => themeObserver.disconnect());

	const render = () => {
		const list = mounted();
		const base = frames.get(0);

		if (base) paint(base, 0, 1, clamp01(depth));

		for (let index = 1; index <= list.length; index++) {
			const entry = frames.get(index);

			if (!entry) continue;

			paint(entry, index, clamp01(depth - (index - 1)), clamp01(depth - index));
		}

		fillSurfaces();
		paintSideBacking(backingFrame());
	};

	const surfaceAt = (index: number) => {
		if (index === 0 && split()) {
			return (
				element?.querySelector<HTMLElement>("[data-split-empty]") ?? undefined
			);
		}

		return (
			frames
				.get(index)
				?.frame.querySelector<HTMLElement>(":scope > [data-pane-surface]") ??
			undefined
		);
	};

	const backingFrame = () => {
		const list = mounted();

		for (let index = list.length; index >= 1; index--) {
			const entered = clamp01(depth - (index - 1));

			if (entered <= 0) continue;
			if (entered >= 1) return { under: surfaceAt(index) };

			if (isSheetLayer(list[index - 1]) && sheetAxis === "y") {
				return { under: surfaceAt(index - 1) };
			}

			const surface = surfaceAt(index);
			const left = split() ? splitColumns().paneLeft : 0;

			return {
				under: surfaceAt(index - 1),
				slide: surface && {
					surface,
					scrim: SCRIM_OPACITY * entered,
					edge: left + (1 - entered) * paneWidth(),
				},
			};
		}

		return { under: surfaceAt(0) };
	};

	const fillSurfaces = (settled = Number.isInteger(depth)) => {
		for (const [index, entry] of frames) {
			if (index === 0 || depth > index - 1) {
				fillPaneSurface(entry.frame, settled);
			}
		}
	};

	const paint = (
		entry: Frame,
		index: number,
		entered: number,
		covered: number,
	) => {
		const style = entry.frame.style;
		const isSplit = split();

		const sheet =
			index > 0 && isSheetLayer(mounted()[index - 1]) && sheetAxis === "y";

		const besideBase = isSplit && index > 0 && !sheet;
		const distance = sheet ? height : paneWidth();

		if (index === 0) {
			style.width = isSplit
				? `${Math.max(splitColumns().baseWidth, heldBaseWidth)}px`
				: "";

			style.contain = isSplit ? "layout" : "";

			if (isSplit) setVars(style, SPLIT_VARS.base);
			else clearVars(style, SPLIT_VARS.base);
		} else {
			style.left = besideBase ? `${splitColumns().paneLeft}px` : "";

			if (besideBase) setVars(style, SPLIT_VARS.pane);
			else clearVars(style, SPLIT_VARS.pane);

			if (entry.scrim) {
				entry.scrim.style.left = besideBase
					? `${splitColumns().paneLeft}px`
					: "";
			}
		}

		const offset =
			index === 0
				? 0
				: entered <= 0
					? Math.ceil(distance) + PARKED_CLEARANCE_PX
					: Math.round((1 - entered) * distance * 100) / 100;

		style.transform =
			offset === 0
				? ""
				: sheet
					? `translate3d(0,${offset}px,0)`
					: `translate3d(${offset}px,0,0)`;

		const top = Math.ceil(depth - 0.0001);
		const underTop = index === top - 1;
		const parked = index === top + 1;
		const settled = !moving();
		const underSheet = top > 0 && isSheetLayer(mounted()[top - 1]);
		const peeking = underTop && (!settled || underSheet);
		const coveredBase = isSplit && index === 0;
		const buried = covered >= 1 && !peeking && !coveredBase;
		const offscreen = entered <= 0 && (!parked || settled);
		const hidden = buried || offscreen;

		style.visibility = hidden ? "hidden" : "";
		setSyncedAnimationsPaused(entry.frame, hidden);

		style.willChange =
			moving() && index > 0 && !hidden && covered < 1 ? "transform" : "";

		const transitioning = entered > 0 && entered < 1;

		if (entry.scrim) {
			entry.scrim.style.visibility = transitioning ? "" : "hidden";
			entry.scrim.style.willChange = transitioning ? "opacity" : "";
			entry.scrim.style.opacity = String(SCRIM_OPACITY * entered);
		}

		if (entry.edge) {
			entry.edge.style.visibility = transitioning && !sheet ? "" : "hidden";
		}
	};

	const stopLoop = () => {
		if (frameRequest) cancelAnimationFrame(frameRequest);

		frameRequest = 0;
		lastTime = 0;
	};

	const blurInactive = () => {
		const focused = document.activeElement;

		if (!(focused instanceof HTMLElement)) return;

		const pane = focused.closest<HTMLElement>("[data-pane-index]");

		if (pane && Number(pane.dataset.paneIndex) !== target) focused.blur();
	};

	const parkable = (layer: Layer | undefined) => {
		return !!layer && !staleLayers.has(layer);
	};

	const settle = () => {
		stopLoop();
		depth = target;
		velocity = 0;
		sheetAxis = "y";

		batch(() => {
			setMoving(false);
			setActiveDepth(target);

			setMounted((list) =>
				list.slice(0, target + (parkable(list[target]) ? 1 : 0)),
			);
		});

		render();
		blurInactive();
		history.sync();
	};

	const tick = (time: number) => {
		const scale = motionScale();

		if (!(scale > 0)) {
			depth = target;
			settle();

			return;
		}

		const elapsed =
			lastTime === 0
				? 1 / 60
				: Math.min(MAX_FRAME_SECONDS, (time - lastTime) / 1000);

		const seconds = elapsed / scale;

		lastTime = time;

		const next: SpringState = stepSpring(
			{ position: depth, velocity },
			target,
			paneSpring,
			seconds,
		);

		depth = next.position;
		velocity = next.velocity;

		if (isAtRest(next, target)) {
			settle();

			return;
		}

		render();
		frameRequest = requestAnimationFrame(tick);
	};

	const fadeIn = (index: number) => {
		const entry = frames.get(index);

		entry?.frame.animate([{ opacity: 0 }, { opacity: 1 }], {
			duration: REDUCED_FADE_MS,
			easing: "ease-out",
		});
	};

	const animateTo = (
		next: number,
		initialVelocity?: number,
		fromGesture = false,
	) => {
		const clamped = Math.max(0, Math.min(mounted().length, next));

		target = clamped;
		blurInactive();
		setActiveDepth(clamped);

		if (reducedMotion()) {
			const opening = clamped > depth;

			depth = clamped;
			settle();

			if (opening && !fromGesture) fadeIn(clamped);

			return;
		}

		if (initialVelocity !== undefined) {
			velocity = initialVelocity * motionScale();
		}

		setMoving(true);

		if (!frameRequest) frameRequest = requestAnimationFrame(tick);
	};

	const jump = (next: number) => {
		stopLoop();
		target = next;
		depth = next;
		settle();
	};

	const setRoot = (next: Root, _options: SetRootOptions = {}) => {
		untrack(() => {
			const current = root();

			if (current.tab !== next.tab || current.space !== next.space) {
				for (const layer of mounted()) staleLayers.add(layer);

				if (split() && target > 0) {
					setMounted([]);
					jump(0);
				} else if (!moving()) {
					setMounted((list) => list.slice(0, target));
				}
			}

			setRootSignal(next);

			if (target === 0 && !moving()) history.sync();
		});
	};

	const pushedFromBase = () => {
		if (!split() || target === 0) return false;
		if (inBase(document.activeElement)) return true;

		return performance.now() - basePressAt < BASE_ORIGIN_MS;
	};

	const replacesConversation = (layer: Layer) => {
		return (
			layer.kind === "chat" &&
			conversationStart(mounted().slice(0, target)) < target
		);
	};

	const openChat = (layer: Layer) => {
		const list = mounted();
		const start = conversationStart(list.slice(0, target));

		if (sameLayer(list[start], layer)) {
			animateTo(start + 1, 0);

			return;
		}

		setMounted([...list.slice(0, start), layer]);
		jump(start + 1);
	};

	const push = (layer: Layer) => {
		if (pushedFromBase()) {
			basePressAt = Number.NEGATIVE_INFINITY;
			setMounted([layer]);
			jump(1);

			return;
		}

		const list = mounted();
		const top = list[target - 1];

		if (sameLayer(top, layer)) return;

		if (replacesConversation(layer)) {
			openChat(layer);

			return;
		}

		const existing = list[target];
		const reused = parkable(existing) && sameLayer(existing, layer);
		const next = target + 1;

		setMounted([
			...list.slice(0, target),
			reused ? (existing as Layer) : layer,
		]);

		setActiveDepth(next);
		target = next;
		history.sync();

		if (reused) {
			animateTo(next, 0);

			return;
		}

		setMoving(true);
		render();
		cancelAnimationFrame(pushRequest);

		pushRequest = requestAnimationFrame(() => {
			if (target === next && !gesture) animateTo(next, 0);
		});
	};

	const showDetail = (layer: Layer) => {
		setMounted([layer]);
		jump(1);
	};

	const replaceTop = (layer: Layer) => {
		if (target === 0) {
			push(layer);

			return;
		}

		if (replacesConversation(layer)) {
			openChat(layer);

			return;
		}

		setMounted((list) => [...list.slice(0, target - 1), layer]);
		history.sync();
	};

	const retargetThread = (thread: string, home: ThreadHome) => {
		untrack(() => {
			const list = mounted();
			const next = retargetLayers(list, thread, home);

			if (!next) return;

			for (const [index, layer] of next.entries()) {
				const previous = list[index];

				if (previous && staleLayers.has(previous)) staleLayers.add(layer);
			}

			formerPaths.record(list, next);
			setMounted(next);
			history.sync();
		});
	};

	const pop = () => {
		if (target === 0) return false;
		if (blocksPop(target - 1, () => void pop())) return true;

		animateTo(target - 1, 0);

		return true;
	};

	const popTo = (next: number) => {
		if (next >= target) return;
		if (blocksPop(next, () => popTo(next))) return;

		animateTo(next, 0);
	};

	const forwardCandidate = (top: Layer | undefined) => {
		if (options.canForward && !options.canForward(top)) return undefined;

		const parked = mounted()[target];
		const candidate = options.forward(top, root());

		if (!candidate) return undefined;

		return parked && sameLayer(parked, candidate) ? parked : candidate;
	};

	const allow = (direction: PanDirection, origin: EventTarget | null) => {
		if (held && depth !== Math.round(depth)) return true;
		if (split() && inBase(origin)) return false;

		const top = mounted()[target - 1];

		if (direction === "back") {
			return target > 0 && !blocksPop(target - 1, () => void pop());
		}

		return !!forwardCandidate(top);
	};

	const startGesture = (direction: PanDirection) => {
		if (element) width = boxSize(element).width || width;

		sheetAxis = "x";

		const rounded = Math.round(depth);
		const midFlight = Math.abs(depth - rounded) > 0.001 || target !== rounded;

		if (midFlight) {
			gesture = {
				start: depth,
				min: Math.min(Math.floor(depth), target),
				max: Math.max(Math.ceil(depth), target),
			};
		} else if (direction === "back") {
			gesture = { start: depth, min: rounded - 1, max: rounded };
		} else {
			const top = mounted()[rounded - 1];
			const candidate = forwardCandidate(top);

			if (candidate) {
				setMounted((list) => [...list.slice(0, rounded), candidate]);
			}

			gesture = { start: depth, min: rounded, max: rounded + 1 };
		}

		held = false;
		lastProjected = undefined;
		setMoving(true);
		render();
	};

	const moveGesture = (dx: number) => {
		if (!gesture) return;

		const raw = gesture.start - dx / paneWidth();

		depth = bandedValue(raw, gesture.min, gesture.max, 0.25);

		const projected = Math.round(
			Math.min(gesture.max, Math.max(gesture.min, depth)),
		);

		if (lastProjected !== undefined && projected !== lastProjected) {
			haptics.selection();
		}

		lastProjected = projected;
		render();
	};

	const endGesture = (_dx: number, velocityX: number) => {
		if (!gesture) return;

		const depthVelocity = -velocityX / paneWidth();

		const next = projectedTarget({
			position: depth,
			velocity: depthVelocity,
			min: gesture.min,
			max: gesture.max,
		});

		gesture = undefined;
		animateTo(next, depthVelocity, true);
	};

	const cancelGesture = () => {
		if (!gesture) return;

		gesture = undefined;
		held = false;
		animateTo(target, 0, true);
	};

	const bindSheet = (frame: HTMLElement, index: number) => {
		return bindSheetDrag(frame, {
			enabled: () =>
				target === index && !blocksPop(index - 1, () => popTo(index - 1)),
			onStart: () => {
				if (element) height = boxSize(element).height || height;

				sheetAxis = "y";
				stopLoop();
				gesture = { start: depth, min: index - 1, max: index };
				held = false;
				lastProjected = undefined;
				setMoving(true);
				render();
			},
			onMove: (dy) => {
				if (!gesture) return;

				const raw = gesture.start - dy / height;

				depth = bandedValue(raw, gesture.min, gesture.max, 0.25);
				render();
			},
			onEnd: (_dy, velocityY) => {
				if (!gesture) return;

				const depthVelocity = -velocityY / height;

				const next = projectedTarget({
					position: depth,
					velocity: depthVelocity,
					min: gesture.min,
					max: gesture.max,
				});

				gesture = undefined;
				animateTo(next, depthVelocity, true);
			},
		});
	};

	const attach = (node: HTMLElement) => {
		element = node;

		const measure = () => {
			const size = boxSize(node);

			width = size.width || width;
			height = size.height || height;
			setSplit(width >= SPLIT_MIN_WIDTH);
		};

		measure();

		const observer = new ResizeObserver(() => {
			measure();
			render();
		});

		observer.observe(node);

		let surfaceFrame = 0;

		const refreshSurfaces = () => {
			surfaceFrame = 0;
			fillSurfaces(false);
			paintSideBacking(backingFrame());
		};

		const surfaceObserver = new MutationObserver(() => {
			if (surfaceFrame || !untrack(sideColumn)) return;

			surfaceFrame = requestAnimationFrame(refreshSurfaces);
		});

		surfaceObserver.observe(node, { childList: true, subtree: true });

		onCleanup(() => {
			surfaceObserver.disconnect();
			cancelAnimationFrame(surfaceFrame);
		});

		const swallowInactive = (event: MouseEvent) => {
			if (!moving()) return;

			const pane = (event.target as Element | null)?.closest?.<HTMLElement>(
				"[data-pane-index]",
			);

			if (!pane || Number(pane.dataset.paneIndex) === target) return;

			event.preventDefault();
			event.stopPropagation();
		};

		const notePress = (event: PointerEvent) => {
			if (inBase(event.target)) basePressAt = performance.now();
		};

		node.addEventListener("click", swallowInactive, true);
		node.addEventListener("pointerdown", notePress, true);

		const unbind = bindPan(node, {
			enabled: () => true,
			allow,
			onPress: () => {
				if (!frameRequest) return;

				stopLoop();
				held = true;
				velocity = 0;
			},
			onRelease: () => {
				if (!held) return;

				held = false;
				animateTo(target, 0, true);
			},
			onStart: startGesture,
			onMove: moveGesture,
			onEnd: endGesture,
			onCancel: cancelGesture,
		});

		onCleanup(() => {
			observer.disconnect();
			node.removeEventListener("click", swallowInactive, true);
			node.removeEventListener("pointerdown", notePress, true);
			unbind();
			stopLoop();
			cancelAnimationFrame(pushRequest);
			history.dispose();
			unregisterBack?.();
		});

		const unregisterBack = options.history
			? undefined
			: registerSystemBack(history.back);

		history.seed(committed());
		render();
	};

	const registerFrame = (index: number, entry: Frame) => {
		frames.set(index, entry);

		if (element) render();
	};

	const unregisterFrame = (index: number, entry: Frame) => {
		setSyncedAnimationsPaused(entry.frame, false);

		if (frames.get(index)?.frame === entry.frame) frames.delete(index);
	};

	return {
		root,
		setRoot,
		mounted,
		activeDepth,
		moving,
		split,
		splitColumns,
		showDetail,
		push,
		replaceTop,
		retargetThread,
		pop,
		popTo,
		forcePop: () => {
			if (target === 0) return;

			const top = mounted()[target - 1];

			if (top) staleLayers.add(top);

			animateTo(target - 1, 0);
		},
		setPopGuard,
		registerLeave: leave.register,
		confirmLeave: leave.confirm,
		leaveGuard: leave.guard,
		depth: () => target,
		attach,
		registerFrame,
		unregisterFrame,
		bindSheet,
		top: (): Layer | undefined => mounted()[activeDepth() - 1],
		isVisible: (match: (layer: Layer) => boolean) => {
			const top = mounted()[activeDepth() - 1];

			return !!top && match(top);
		},
	};
};

export type Stack = ReturnType<typeof createStack>;

export type Navigator = Pick<
	Stack,
	| "root"
	| "setRoot"
	| "mounted"
	| "activeDepth"
	| "moving"
	| "push"
	| "replaceTop"
	| "retargetThread"
	| "pop"
	| "popTo"
	| "forcePop"
	| "setPopGuard"
	| "registerLeave"
	| "confirmLeave"
	| "leaveGuard"
	| "depth"
	| "top"
	| "isVisible"
>;

export const StackContext = createContext<Navigator>();

export const useStack = () => {
	const stack = useContext(StackContext);

	if (!stack) throw new Error("useStack needs a StackContext provider");

	return stack;
};
