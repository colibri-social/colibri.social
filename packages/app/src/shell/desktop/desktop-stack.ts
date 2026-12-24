import { batch, createSignal, untrack } from "solid-js";
import { readStored, writeStored } from "../../data/persist";
import {
	browserHistory,
	createHistorySync,
	type HistoryPort,
} from "../history-sync";
import { type Layer, type Root, routeRoot, sameLayer } from "../layers";
import { createLeaveGuard } from "../leave-guard";
import {
	createFormerPaths,
	retargetLayers,
	type ThreadHome,
} from "../retarget";
import type { Navigator, PopGuard, SetRootOptions } from "../stack";
import {
	type DesktopRoute,
	desktopRoute,
	isFullThread,
	parseDesktopPath,
	routeLayers,
	visibleLayers,
} from "./desktop-route";

type CommitMode = "sync" | "external" | "deferred";

const MEMBERS_KEY = "colibri:desktop-members-open";

const storedMembersOpen = () => {
	return readStored(MEMBERS_KEY) !== "false";
};

const reuse = <T extends Layer>(
	previous: T | undefined,
	next: T | undefined,
) => {
	return previous && next && sameLayer(previous, next) ? previous : next;
};

const keepIdentity = (
	previous: DesktopRoute,
	next: DesktopRoute,
): DesktopRoute => {
	return {
		...next,
		chat: reuse(previous.chat, next.chat),
		pane: reuse(previous.pane, next.pane),
		overlay: reuse(previous.overlay, next.overlay),
		notFound: reuse(previous.notFound, next.notFound),
		modal: next.modal.map(
			(layer, index) => reuse(previous.modal[index], layer) ?? layer,
		),
	};
};

const baseLayers = (route: DesktopRoute): Layer[] => {
	return routeLayers({ ...route, modal: [] });
};

const chatAt = (path: string) => {
	const layers = parseDesktopPath(path).layers;
	const top = layers.at(-1);

	return layers.length === 1 && top?.kind === "chat" ? top : undefined;
};

const switchesChannel = (from: string, to: string) => {
	const previous = chatAt(from);
	const next = chatAt(to);

	return (
		!!previous &&
		!!next &&
		(previous.space !== next.space || previous.channel !== next.channel)
	);
};

const samePane = (a: DesktopRoute["pane"], b: DesktopRoute["pane"]) => {
	if (a?.kind === "thread" && b?.kind === "thread") {
		return a.space === b.space && a.thread === b.thread;
	}

	return sameLayer(a, b);
};

const branchDepth = (
	current: DesktopRoute,
	next: DesktopRoute,
	layer: Layer,
) => {
	const pane = current.pane;

	const opensView =
		layer.kind === "chat" ||
		layer.kind === "thread" ||
		layer.kind === "threadDraft";

	if (!pane || !opensView || samePane(pane, next.pane)) return undefined;

	if (!isFullThread(pane) && sameLayer(current.chat, next.chat)) {
		return undefined;
	}

	return routeLayers(current).indexOf(pane) + 1;
};

export const createDesktopStack = (
	options: { history?: HistoryPort; initialPath?: string } = {},
) => {
	const port = options.history ?? browserHistory();
	const initial = parseDesktopPath(options.initialPath ?? port.path());

	const [route, setRoute] = createSignal<DesktopRoute>(
		desktopRoute(initial.root, initial.layers),
	);

	const [membersOpen, setMembersOpenSignal] = createSignal(
		route().membersOpen ?? storedMembersOpen(),
	);

	const [restingAtBase, setRestingAtBase] = createSignal(false);
	let popGuard: PopGuard | undefined;
	const formerPaths = createFormerPaths();

	const layers = () => {
		return routeLayers(route());
	};

	const setMembersOpen = (open: boolean) => {
		setMembersOpenSignal(open);
		writeStored(MEMBERS_KEY, String(open));
	};

	const leave = createLeaveGuard(() => layers().length);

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

	const history = createHistorySync({
		port,
		parse: parseDesktopPath,
		pushesSwitch: (from, to) =>
			switchesChannel(from, to) && !formerPaths.take(layers().at(-1), from),
		route: () => ({ root: route().root, layers: layers() }),
		onExternal: (navigation) => {
			if (blocksPop(navigation.depth, () => popTo(navigation.depth))) {
				history.sync();

				return;
			}

			const here = layers().slice(0, navigation.depth);

			if (formerPaths.matches(here.at(-1), navigation.path)) {
				apply(here);

				return;
			}

			const current = route();
			const keep = baseLayers(current).slice(0, navigation.depth);

			commit(
				desktopRoute(routeRoot(navigation.route) ?? current.root, [
					...keep,
					...navigation.route.layers,
				]),
				"external",
			);
		},
	});

	const commit = (incoming: DesktopRoute, mode: CommitMode = "sync") => {
		const next = keepIdentity(route(), incoming);

		batch(() => {
			if (next.membersOpen) setMembersOpen(true);

			setRestingAtBase(mode === "external" && routeLayers(next).length === 0);

			setRoute({ ...next, membersOpen: undefined });
		});

		if (mode === "sync") history.sync();
	};

	const apply = (list: Layer[], root: Root = route().root) => {
		return commit(desktopRoute(root, list));
	};

	const push = (layer: Layer) => {
		const list = layers();

		if (sameLayer(list.at(-1), layer)) return;

		if (layer.kind === "pack" && list.at(-1)?.kind === "pack") {
			return apply([...list.slice(0, -1), layer]);
		}

		const current = route();
		const next = desktopRoute(current.root, [...list, layer]);
		const kept = branchDepth(current, next, layer);

		if (kept === undefined) return commit(next);

		commit(next, "deferred");
		history.branch(kept);
	};

	const replaceTop = (layer: Layer) => {
		const list = layers();

		apply([...list.slice(0, -1), layer]);
	};

	const retargetThread = (thread: string, home: ThreadHome) => {
		untrack(() => {
			const list = layers();
			const next = retargetLayers(list, thread, home);

			if (!next) return;

			commit(desktopRoute(route().root, next), "deferred");
			formerPaths.record(list, layers());
			history.sync();
		});
	};

	const popTo = (next: number, force = false) => {
		const list = layers();

		if (next >= list.length) return;
		if (!force && blocksPop(next, () => popTo(next))) return;

		apply(list.slice(0, Math.max(0, next)));
	};

	const pop = () => {
		const list = layers();

		if (list.length === 0) return false;
		if (blocksPop(list.length - 1, () => void pop())) return true;

		apply(list.slice(0, -1));

		return true;
	};

	const setRoot = (next: Root, options: SetRootOptions = {}) => {
		untrack(() => {
			const current = route();

			if (next.tab === "settings" || next.tab === "profile") {
				apply(layers(), next);

				return;
			}

			if (next.tab !== "spaces") return;
			if (next.space === current.root.space) return;

			if (!current.root.space) {
				apply(layers(), next);

				return;
			}

			if (!options.force && blocksPop(0, () => setRoot(next))) return;

			commit(
				desktopRoute({ tab: "spaces", space: next.space }, []),
				current.chat ? "deferred" : "sync",
			);
		});
	};

	const openBase = (chat: Layer, above: Layer[] = []) => {
		return apply([chat, ...above, ...layers()]);
	};

	const setPopGuard = (guard: PopGuard) => {
		popGuard = guard;

		return () => {
			if (popGuard === guard) popGuard = undefined;
		};
	};

	history.seed({ root: route().root, layers: layers() });

	const navigator: Navigator = {
		root: () => route().root,
		setRoot,
		mounted: layers,
		activeDepth: () => layers().length,
		depth: () => layers().length,
		moving: () => false,
		push,
		replaceTop,
		retargetThread,
		pop,
		popTo: (next: number) => popTo(next),
		forcePop: () => popTo(layers().length - 1, true),
		setPopGuard,
		registerLeave: leave.register,
		confirmLeave: leave.confirm,
		leaveGuard: leave.guard,
		top: () => layers().at(-1),
		isVisible: (match) => visibleLayers(route()).some(match),
	};

	return {
		navigator,
		route,
		membersOpen,
		setMembersOpen,
		restingAtBase,
		openBase,
		flushHistory: history.sync,
		dispose: history.dispose,
	};
};

export type DesktopStack = ReturnType<typeof createDesktopStack>;
