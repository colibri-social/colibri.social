import {
	type Accessor,
	createEffect,
	createSignal,
	onCleanup,
	untrack,
} from "solid-js";
import {
	BLEED_CELLS,
	BLEED_PAD,
	BLEED_TILE_CELLS,
	getImageBleed,
} from "../../utils/image-bleed";

type RailTintLayer = "a" | "b";

export type RailTintLayers = {
	a: string | null;
	b: string | null;
	front: RailTintLayer;
};

export type RailTintSource = {
	src: string | undefined;
};

export type RailTileMetrics = {
	width: number;
	icon: number;
	tabLeft: number;
	tabRing: number;
	activeInset: number;
};

type Resolved = {
	tile: string | null;
};

export const railTileGeometry = (metrics: RailTileMetrics, fillet: number) => {
	const image = metrics.icon - metrics.activeInset * 2;
	const cell = image / BLEED_CELLS;
	const reach = cell * BLEED_PAD;
	const imageLeft = (metrics.width - metrics.icon) / 2 + metrics.activeInset;
	const imageTop = metrics.tabRing + metrics.activeInset;

	return {
		size: cell * BLEED_TILE_CELLS,
		tabX: imageLeft - metrics.tabLeft - reach,
		tabY: imageTop + fillet - reach,
		joinX: imageLeft - metrics.width - reach,
		joinY: imageTop - reach,
	};
};

const railTabShape = (
	width: number,
	height: number,
	fillet: number,
	radius: number,
) => {
	const bottom = height - fillet;

	return [
		`M ${radius} ${fillet}`,
		`L ${width - fillet} ${fillet}`,
		`A ${fillet} ${fillet} 0 0 0 ${width} 0`,
		`L ${width} ${height}`,
		`A ${fillet} ${fillet} 0 0 0 ${width - fillet} ${bottom}`,
		`L ${radius} ${bottom}`,
		`A ${radius} ${radius} 0 0 1 0 ${bottom - radius}`,
		`L 0 ${fillet + radius}`,
		`A ${radius} ${radius} 0 0 1 ${radius} ${fillet}`,
		"Z",
	].join(" ");
};

export const railTabMask = (
	width: number,
	height: number,
	fillet: number,
	radius: number,
) => {
	const path = railTabShape(width, height, fillet, radius);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><path d="${path}"/></svg>`;

	return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

export const railTintImage = (tile: string | null) => {
	return tile ? `url("${tile}")` : "none";
};

export const railTintFill = (tile: string | null) => {
	return tile ? "var(--secondary)" : "var(--primary)";
};

export const railTintEdgeFade = (fadeTop: string, fade: string) => {
	return `linear-gradient(to bottom, var(--muted) 0, transparent ${fadeTop}, transparent calc(100% - ${fade}), var(--muted) 100%)`;
};

const nextLayers = (
	previous: RailTintLayers,
	tile: string | null,
	instant: boolean,
): RailTintLayers => {
	const shown = previous.front === "a" ? previous.a : previous.b;

	if (shown === tile) return previous;
	if (instant) return { ...previous, [previous.front]: tile };

	const back = previous.front === "a" ? "b" : "a";

	return { ...previous, [back]: tile, front: back };
};

export const createRailTint = (options: {
	source: Accessor<RailTintSource | undefined>;
	animate: Accessor<boolean>;
}) => {
	const [resolved, setResolved] = createSignal<Resolved>();

	const [layers, setLayers] = createSignal<RailTintLayers>({
		a: null,
		b: null,
		front: "a",
	});

	let settled = false;

	createEffect(() => {
		const source = options.source();

		if (!source) return;

		const src = source.src;

		if (!src) {
			setResolved({ tile: null });

			return;
		}

		let current = true;

		void getImageBleed(src).then((tile) => {
			if (current) setResolved({ tile: tile ?? null });
		});

		onCleanup(() => {
			current = false;
		});
	});

	createEffect(() => {
		const next = resolved();

		if (!next) return;

		const instant = !settled || !untrack(options.animate);

		settled = true;
		setLayers((previous) => nextLayers(previous, next.tile, instant));
	});

	return layers;
};
