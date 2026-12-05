import { type Accessor, createSignal } from "solid-js";

export type FoldCrease = {
	start: number;
	end: number;
};

type NativeRegion = {
	x: number;
	y: number;
	width: number;
	height: number;
};

type NativeCorners = {
	topLeft: number;
	topRight: number;
	bottomLeft: number;
	bottomRight: number;
};

type NativeGeometry = {
	width: number;
	height: number;
	creases: NativeRegion[];
	corners?: NativeCorners;
	safeArea?: { top: number; right?: number };
	occlusions?: NativeRegion[];
	regularWidth?: boolean;
};

export type SideColumn = {
	center: number;
	top: number;
};

declare global {
	interface Window {
		__colibriDisplayGeometryLast?: NativeGeometry;
	}
}

export const DISPLAY_GEOMETRY_EVENT = "colibri-display-geometry";

export const FOLD_CREASE_START_VAR = "--fold-crease-start";

export const FOLD_CREASE_END_VAR = "--fold-crease-end";

export const HEADER_CORNER_LEFT_VAR = "--header-corner-inset-left";

const HEADER_CORNER_RIGHT_VAR = "--header-corner-inset-right";

const SIDE_COLUMN_CENTER_VAR = "--side-column-center";

const SIDE_COLUMN_TOP_VAR = "--side-column-top";

const HEADER_CENTER = 22;

const CONTROL_RADIUS = 18;

const GLYPH_RADIUS = 14;

const CORNER_MARGIN = 4;

const STATUS_CENTER_INSET = 48;

export const CREASE_SETTLE_MS = 350;

export const SIDE_COLUMN_SETTLE_MS = 300;

const [crease, setCrease] = createSignal<FoldCrease | undefined>();

export const foldCrease: Accessor<FoldCrease | undefined> = crease;

const [column, setColumn] = createSignal<SideColumn | undefined>();

export const sideColumn: Accessor<SideColumn | undefined> = column;

export const creaseFrom = (geometry: NativeGeometry | undefined) => {
	const region = geometry?.creases.find(
		(candidate) => candidate.width > 0 && candidate.height >= geometry.height,
	);

	if (!region) return undefined;

	return { start: region.x, end: region.x + region.width };
};

export const sideColumnFrom = (
	geometry: NativeGeometry | undefined,
): SideColumn | undefined => {
	const width = geometry?.safeArea?.right ?? 0;

	if (!geometry || width <= 0) return undefined;

	const occlusion = geometry.occlusions?.find(
		(region) =>
			region.y <= 0 &&
			Math.abs(region.x + region.width - geometry.width) < 1 &&
			region.width <= width + 1,
	);

	if (!occlusion) return undefined;

	return { center: STATUS_CENTER_INSET, top: occlusion.y + occlusion.height };
};

export const cornerInset = (radius: number, centerY: number) => {
	const reach = radius - GLYPH_RADIUS - CORNER_MARGIN;
	const rise = radius - centerY;

	if (radius <= 0 || rise <= 0 || reach <= 0) return 0;

	const span = Math.sqrt(Math.max(0, reach * reach - rise * rise));

	return Math.max(0, Math.ceil(radius - span - CONTROL_RADIUS));
};

const applyCorners = (root: HTMLElement, geometry?: NativeGeometry) => {
	const centerY = (geometry?.safeArea?.top ?? 0) + HEADER_CENTER;
	const corners = geometry?.regularWidth ? geometry.corners : undefined;
	const left = cornerInset(corners?.topLeft ?? 0, centerY);
	const right = cornerInset(corners?.topRight ?? 0, centerY);

	root.style.setProperty(HEADER_CORNER_LEFT_VAR, `${left}px`);
	root.style.setProperty(HEADER_CORNER_RIGHT_VAR, `${right}px`);

	if (geometry?.safeArea && geometry.safeArea.top === 0) {
		root.dataset.flushTop = "";
	} else {
		delete root.dataset.flushTop;
	}
};

const applySideColumn = (root: HTMLElement, next?: SideColumn) => {
	if (next) {
		root.style.setProperty(SIDE_COLUMN_CENTER_VAR, `${next.center}px`);
		root.style.setProperty(SIDE_COLUMN_TOP_VAR, `${next.top}px`);
		root.dataset.sideColumn = "";
	} else {
		root.style.removeProperty(SIDE_COLUMN_CENTER_VAR);
		root.style.removeProperty(SIDE_COLUMN_TOP_VAR);
		delete root.dataset.sideColumn;
	}

	setColumn(next);
};

const apply = (root: HTMLElement, next: FoldCrease | undefined) => {
	setCrease(next);

	if (!next) {
		root.style.removeProperty(FOLD_CREASE_START_VAR);
		root.style.removeProperty(FOLD_CREASE_END_VAR);
		delete root.dataset.foldCrease;

		return;
	}

	root.style.setProperty(FOLD_CREASE_START_VAR, `${next.start}px`);
	root.style.setProperty(FOLD_CREASE_END_VAR, `${next.end}px`);
	root.dataset.foldCrease = "";
};

const sameColumn = (left?: SideColumn, right?: SideColumn) => {
	return left?.center === right?.center && left?.top === right?.top;
};

export const installDisplayGeometry = (
	root: HTMLElement = document.documentElement,
) => {
	let creaseTimer: ReturnType<typeof setTimeout> | undefined;
	let columnTimer: ReturnType<typeof setTimeout> | undefined;

	const updateCrease = (next: FoldCrease | undefined, initial: boolean) => {
		clearTimeout(creaseTimer);
		creaseTimer = undefined;

		if (initial || !next || crease()) {
			apply(root, next);

			return;
		}

		creaseTimer = setTimeout(() => {
			creaseTimer = undefined;
			apply(root, next);
		}, CREASE_SETTLE_MS);
	};

	const updateColumn = (next: SideColumn | undefined, initial: boolean) => {
		clearTimeout(columnTimer);
		columnTimer = undefined;

		if (sameColumn(column(), next)) return;

		if (initial) {
			applySideColumn(root, next);

			return;
		}

		columnTimer = setTimeout(() => {
			columnTimer = undefined;
			applySideColumn(root, next);
		}, SIDE_COLUMN_SETTLE_MS);
	};

	const update = (geometry: NativeGeometry | undefined, initial = false) => {
		updateCrease(creaseFrom(geometry), initial);
		applyCorners(root, geometry);
		updateColumn(sideColumnFrom(geometry), initial);
	};

	const onGeometry = (event: Event) => {
		update((event as CustomEvent<NativeGeometry>).detail);
	};

	update(window.__colibriDisplayGeometryLast, true);
	window.addEventListener(DISPLAY_GEOMETRY_EVENT, onGeometry);

	return () => {
		window.removeEventListener(DISPLAY_GEOMETRY_EVENT, onGeometry);
		clearTimeout(creaseTimer);
		clearTimeout(columnTimer);
		apply(root, undefined);
		applySideColumn(root, undefined);
		root.style.removeProperty(HEADER_CORNER_LEFT_VAR);
		root.style.removeProperty(HEADER_CORNER_RIGHT_VAR);
		delete root.dataset.flushTop;
	};
};
