import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	REBALANCE_MAX_MS,
	REBALANCE_MIN_MS,
	startRebalancer,
} from "./rebalancer.js";

const setup = (random: () => number) => {
	const order: string[] = [];

	const stop = startRebalancer({
		nodes: {
			refresh: async () => {
				order.push("refresh");
			},
		},
		connection: { rebalance: () => order.push("rebalance") },
		random,
	});

	return { order, stop };
};

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("startRebalancer", () => {
	it.each([
		[0, REBALANCE_MIN_MS],
		[1, REBALANCE_MAX_MS],
	])("waits between the limits for random %s", async (value, delay) => {
		const { order, stop } = setup(() => value);

		await vi.advanceTimersByTimeAsync(delay - 1);
		expect(order).toEqual([]);

		await vi.advanceTimersByTimeAsync(1);
		expect(order).toEqual(["refresh", "rebalance"]);

		await vi.advanceTimersByTimeAsync(delay);
		expect(order).toHaveLength(4);
		stop();
	});

	it("does nothing after it stops", async () => {
		const { order, stop } = setup(() => 0);

		stop();
		await vi.advanceTimersByTimeAsync(REBALANCE_MAX_MS * 2);

		expect(order).toEqual([]);
		expect(vi.getTimerCount()).toBe(0);
	});
});
