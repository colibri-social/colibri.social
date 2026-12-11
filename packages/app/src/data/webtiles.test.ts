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

const fakeTile = (manifest: object = {}) => {
	return {
		manifest,
		resolvePath: vi.fn(async () => ({ ok: false, headers: {} })),
		close: vi.fn(async () => true),
	} as unknown as Tile;
};

let webtiles: typeof import("./webtiles");

beforeEach(async () => {
	vi.resetModules();
	webtiles = await import("./webtiles");
});

const loadTile = () => {
	return vi.mocked(webtiles.mothership().loadTile);
};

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

describe("getWebtileCard", () => {
	it("load a webtile not seen yet", async () => {
		const fakedTile = fakeTile({ name: "game" });

		loadTile().mockResolvedValue(fakedTile);

		const card = await webtiles.getWebtileCard(URI).card;

		expect(loadTile()).toHaveBeenCalledTimes(1);
		expect(loadTile()).toHaveBeenCalledWith(URI, {});
		expect(card).toMatchObject({ name: "game", manifest: { name: "game" } });
		expect(fakedTile.close).toHaveBeenCalledTimes(1);
		expect(webtiles.webtileName(URI)).toBe("game");
	});

	it("load webtile already seen", async () => {
		loadTile().mockResolvedValue(fakeTile({ name: "game" }));

		const first = webtiles.getWebtileCard(URI);

		await first.card;
		expect(loadTile()).toHaveBeenCalledTimes(1);

		expect(webtiles.getWebtileCard(URI)).toBe(first);
		expect(loadTile()).toHaveBeenCalledTimes(1);
	});

	it("drop oldest tile once the cache is full", async () => {
		loadTile().mockResolvedValue(fakeTile({ name: "first" }));

		await webtiles.getWebtileCard(URI).card;

		for (let i = 0; i < MAX_TILES; i++) {
			webtiles.getWebtileCard(`${URI}${i}`);
		}

		expect(loadTile()).toHaveBeenCalledTimes(MAX_TILES + 1);

		await webtiles.getWebtileCard(URI).card;
		expect(loadTile()).toHaveBeenCalledTimes(MAX_TILES + 2);
	});
});

describe("forgetWebtile", () => {
	it("load webtile after having been forgotten", async () => {
		loadTile().mockResolvedValue(fakeTile());
		await webtiles.getWebtileCard(URI).card;

		webtiles.forgetWebtile(URI);
		webtiles.getWebtileCard(URI);
		expect(loadTile()).toHaveBeenCalledTimes(2);
	});
});

describe("runWebtile", () => {
	it("load a separate tile for every run", async () => {
		loadTile().mockImplementation(async () => fakeTile());
		await webtiles.getWebtileCard(URI).card;

		const first = await webtiles.runWebtile(URI);
		const second = await webtiles.runWebtile(URI);

		expect(first).not.toBe(second);
		expect(loadTile()).toHaveBeenCalledTimes(3);
	});
});
