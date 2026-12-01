import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetPlaybackVerdicts, playbackSafe } from "./playback-guard";

const webm = (padding: number[]) => {
	const group = [
		0xa0,
		0x80 | (padding.length + 3),
		0x75,
		0xa2,
		0x80 | padding.length,
		...padding,
	];

	const cluster = [0x1f, 0x43, 0xb6, 0x75, 0x80 | group.length, ...group];

	return Uint8Array.from([
		0x1a,
		0x45,
		0xdf,
		0xa3,
		0x80,
		0x18,
		0x53,
		0x80,
		0x67,
		0x80 | cluster.length,
		...cluster,
	]);
};

const serve = (bytes: Uint8Array<ArrayBuffer>) => {
	const fetch = vi.fn(async () => new Response(bytes));

	vi.stubGlobal("fetch", fetch);

	return fetch;
};

afterEach(() => {
	forgetPlaybackVerdicts();
	vi.unstubAllGlobals();
});

describe("playbackSafe", () => {
	it("blocks WebM files with negative DiscardPadding", async () => {
		serve(webm([0xfe, 0xba, 0x29, 0x49]));

		expect(await playbackSafe("https://cdn.test/a.webm", "a")).toBe(false);
	});

	it("allows WebM files without negative DiscardPadding", async () => {
		serve(webm([0x00, 0x10]));

		expect(await playbackSafe("https://cdn.test/b.webm", "b")).toBe(true);
	});

	it("allows other formats", async () => {
		serve(Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]));

		expect(await playbackSafe("https://cdn.test/c.mp4", "c")).toBe(true);
	});

	it("allows playback when the check can't fetch the file", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);

		expect(await playbackSafe("https://cdn.test/d.webm", "d")).toBe(true);
	});

	it("checks each source key once", async () => {
		const fetch = serve(webm([0xff]));

		await playbackSafe("https://cdn.test/e.webm?sig=1", "e");
		await playbackSafe("https://cdn.test/e.webm?sig=2", "e");

		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
