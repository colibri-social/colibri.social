import { type Tile, TileLoadError, TileMothership } from "@dasl/tile-loader";
import { ATTileLoader } from "@dasl/tile-loader/at";
import { createStore } from "solid-js/store";

let tl: TileMothership | undefined;

export const mothership = () => {
	if (!tl) {
		tl = new TileMothership({ loadDomain: "load.webtil.es" });
		tl.init();
		tl.addLoader(new ATTileLoader());
	}
	return tl;
};

const tileImageUrl = async (tile: Tile, src: string | undefined) => {
	if (!src) return undefined;

	const res = await tile.resolvePath(src);
	if (!res.ok) return undefined;

	const blob = new Blob([res.body as BlobPart], {
		type: res.headers["content-type"] ?? "",
	});

	return URL.createObjectURL(blob);
};

export type WebtileImages = { banner?: string; icon?: string };

export type WebtileFailure = "missing" | "failed";

const MISSING_CODES = new Set(["not-found", "record-invalid"]);

export const failureOf = (error: unknown): WebtileFailure => {
	return error instanceof TileLoadError && MISSING_CODES.has(error.code)
		? "missing"
		: "failed";
};

type WebtileEntry = {
	tile: Promise<Tile | false>;
	images: Promise<WebtileImages>;
	loadedTile?: Tile | false;
	loadedImages?: WebtileImages;
	failure?: WebtileFailure;
};

const MAX_TILES = 10;
const cache = new Map<string, WebtileEntry>();

const [names, setNames] = createStore<Record<string, string>>({});

export const webtileName = (uri: string): string | undefined => names[uri];

const loadImages = async (tile: Tile | false): Promise<WebtileImages> => {
	if (!tile) return {};

	const { screenshots, icons } = tile.manifest;
	const [banner, icon] = await Promise.all([
		tileImageUrl(tile, screenshots?.[0]?.src).catch(() => undefined),
		tileImageUrl(tile, icons?.[0]?.src).catch(() => undefined),
	]);

	return { banner, icon };
};

const evict = (uri: string) => {
	const entry = cache.get(uri);
	cache.delete(uri);

	void entry?.images.then(({ banner, icon }) => {
		if (banner) URL.revokeObjectURL(banner);
		if (icon) URL.revokeObjectURL(icon);
	});
};

export const forgetWebtile = (uri: string) => {
	evict(uri);
};

export const getWebtile = (uri: string): WebtileEntry => {
	const hit = cache.get(uri);

	if (hit) {
		// Map keeps insertion order: re-inserting marks it as most recent
		cache.delete(uri);
		cache.set(uri, hit);
		return hit;
	}

	const tile = mothership().loadTile(uri, {});
	const entry: WebtileEntry = {
		tile,
		images: tile.then(loadImages, () => ({})),
	};

	tile.then(
		(loaded) => {
			entry.loadedTile = loaded;

			const name = loaded ? loaded.manifest.name?.trim() : undefined;
			if (name) setNames(uri, name);
		},
		(error: unknown) => {
			entry.failure = failureOf(error);
		},
	);
	void entry.images.then((images) => {
		entry.loadedImages = images;
	});

	cache.set(uri, entry);

	if (cache.size > MAX_TILES) {
		const oldest = cache.keys().next().value;
		if (oldest !== undefined) evict(oldest);
	}

	return entry;
};

type UserAgentData = { brands?: { brand: string }[] };

export const isChromium = (): boolean => {
	if (typeof navigator === "undefined") return false;

	const data = (navigator as Navigator & { userAgentData?: UserAgentData })
		.userAgentData;
	if (data?.brands) {
		return data.brands.some(({ brand }) => brand === "Chromium");
	}

	const ua = navigator.userAgent;
	return (
		!/\bFirefox\b/i.test(ua) && /\b(?:Chrome|Chromium|Edg|OPR)\b/i.test(ua)
	);
};
