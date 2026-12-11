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

export type WebtileFailure = "missing" | "failed";

const MISSING_CODES = new Set(["not-found", "record-invalid"]);

export const failureOf = (error: unknown): WebtileFailure => {
	return error instanceof TileLoadError && MISSING_CODES.has(error.code)
		? "missing"
		: "failed";
};

export type WebtileCard = {
	name?: string;
	manifest: Tile["manifest"];
	banner?: Blob;
	icon?: Blob;
};

export type CardEntry = {
	card: Promise<WebtileCard | false>;
	loaded?: WebtileCard | false;
	failure?: WebtileFailure;
};

export const MAX_TILES = 50;

const cache = new Map<string, CardEntry>();

const [names, setNames] = createStore<Record<string, string>>({});

export const webtileName = (uri: string): string | undefined => {
	return names[uri];
};

const tileBlob = async (tile: Tile, src: string | undefined) => {
	if (!src) return undefined;

	const res = await tile.resolvePath(src);

	if (!res.ok) return undefined;

	return new Blob([res.body as BlobPart], {
		type: res.headers["content-type"] ?? "",
	});
};

const loadCard = async (uri: string): Promise<WebtileCard | false> => {
	const tile = await mothership().loadTile(uri, {});

	if (!tile) return false;

	const { screenshots, icons, name } = tile.manifest;

	const [banner, icon] = await Promise.all([
		tileBlob(tile, screenshots?.[0]?.src).catch(() => undefined),
		tileBlob(tile, icons?.[0]?.src).catch(() => undefined),
	]);

	void tile.close();

	return {
		name: name?.trim() || undefined,
		manifest: tile.manifest,
		banner,
		icon,
	};
};

export const getWebtileCard = (uri: string): CardEntry => {
	const hit = cache.get(uri);

	if (hit) {
		// Map keeps insertion order: re-inserting marks it as most recent
		cache.delete(uri);
		cache.set(uri, hit);

		return hit;
	}

	const entry: CardEntry = { card: loadCard(uri) };

	entry.card.then(
		(card) => {
			entry.loaded = card;

			const name = card ? card.name : undefined;

			if (name) setNames(uri, name);
		},
		(error: unknown) => {
			entry.failure = failureOf(error);
		},
	);

	cache.set(uri, entry);

	if (cache.size > MAX_TILES) {
		const oldest = cache.keys().next().value;

		if (oldest !== undefined) cache.delete(oldest);
	}

	return entry;
};

export const forgetWebtile = (uri: string) => {
	cache.delete(uri);
};

export const runWebtile = (uri: string) => {
	return mothership().loadTile(uri, {});
};
