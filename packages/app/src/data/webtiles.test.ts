import { type Tile, TileLoadError } from "@dasl/tile-loader";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TILES } from "./webtiles";

vi.mock(import("@dasl/tile-loader"), async (importOriginal) => {
	const actual = await importOriginal();

	class FakeMothership {
		init = vi.fn();
		addLoader = vi.fn();
		loadTile = vi.fn();
	}

	return { ...actual, TileMothership: FakeMothership as never };
});

vi.mock(import("@dasl/tile-loader/at"), () => ({
	ATTileLoader: class {} as never,
}));

const URI = "at://did:plc:abc/ing.dasl.masl/game";

const fakeTile = (manifest: object = {}) =>
	({
		manifest,
		resolvePath: vi.fn(async () => ({ ok: false, headers: {} })),
	}) as unknown as Tile;

let webtiles: typeof import("./webtiles");

beforeEach(async () => {
	vi.resetModules();
	webtiles = await import("./webtiles");
});

const loadTile = () => vi.mocked(webtiles.mothership().loadTile);

describe("failureOf", () => {
	it.each([
		[new TileLoadError("not-found", ""), "missing"],
		[new TileLoadError("record-invalid", ""), "missing"],
		[new TileLoadError("network", ""), "failed"],
		[new Error("some-error"), "failed"],
	])("TileLoadError of type %o recognized as %s", (error, expected) => {
		expect(webtiles.failureOf(error)).toBe(expected);
	});
});

describe("getWebtile", () => {
	it("load a webtile not seen yet", async () => {
		const fakedTile = fakeTile({ name: "game" });
		loadTile().mockResolvedValue(fakedTile);

		const tile = await webtiles.getWebtile(URI).tile;

		expect(loadTile()).toHaveBeenCalledTimes(1);
		expect(loadTile()).toHaveBeenCalledWith(URI, {});
		expect(tile).toBe(fakedTile);
		expect(webtiles.webtileName(URI)).toBe("game");
	});

	it("load webtile already seen", async () => {
		const fakedTile = fakeTile({ name: "game" });
		loadTile().mockResolvedValue(fakedTile);

		const first = webtiles.getWebtile(URI);
		await first.tile;
		expect(loadTile()).toHaveBeenCalledTimes(1);

		expect(webtiles.getWebtile(URI)).toBe(first);
		expect(loadTile()).toHaveBeenCalledTimes(1);
	});

	it("drop oldest tile once the cache is full", async () => {
		const first = fakeTile({ name: "first" });
		loadTile().mockResolvedValue(first);

		await webtiles.getWebtile(URI).tile;
		for (let i = 0; i < MAX_TILES; i++) {
			webtiles.getWebtile(`${URI}${i}`);
		}
		expect(loadTile()).toHaveBeenCalledTimes(MAX_TILES + 1);

		await webtiles.getWebtile(URI).tile;
		expect(loadTile()).toHaveBeenCalledTimes(MAX_TILES + 2);
	});
});

describe("forgetWebtile", () => {
	it("load webtile after having been forgotten", async () => {
		loadTile().mockResolvedValue(fakeTile());
		await webtiles.getWebtile(URI).tile;

		webtiles.forgetWebtile(URI);
		webtiles.getWebtile(URI);
		expect(loadTile()).toHaveBeenCalledTimes(2);
	});
});
