import { describe, expect, it } from "vitest";
import { settleLimited } from "./settle-limited";

const tick = () => {
	return new Promise((resolve) => setTimeout(resolve, 0));
};

describe("settleLimited", () => {
	it("returns results in input order", async () => {
		const results = await settleLimited([30, 10, 20], 3, async (ms) => {
			await new Promise((resolve) => setTimeout(resolve, ms));

			return ms;
		});

		expect(results).toEqual([
			{ status: "fulfilled", value: 30 },
			{ status: "fulfilled", value: 10 },
			{ status: "fulfilled", value: 20 },
		]);
	});

	it("never runs more tasks than the limit at once", async () => {
		let running = 0;
		let peak = 0;

		await settleLimited(
			Array.from({ length: 20 }, (_, i) => i),
			4,
			async () => {
				running += 1;
				peak = Math.max(peak, running);
				await tick();
				running -= 1;
			},
		);

		expect(peak).toBe(4);
	});

	it("reports failures without stopping other tasks", async () => {
		const failure = new Error("nope");

		const results = await settleLimited([1, 2, 3], 2, async (value) => {
			if (value === 2) throw failure;

			return value;
		});

		expect(results).toEqual([
			{ status: "fulfilled", value: 1 },
			{ status: "rejected", reason: failure },
			{ status: "fulfilled", value: 3 },
		]);
	});

	it("resolves to an empty list for no items", async () => {
		expect(await settleLimited([], 6, async () => 1)).toEqual([]);
	});
});
