import { describe, expect, it } from "vitest";
import { createStateStore } from "./state.js";

describe("createStateStore", () => {
	it("notifies listeners of a key only when its value changes", () => {
		const store = createStateStore({ count: 0, label: "a" });
		const counts: number[] = [];
		const labels: string[] = [];

		store.on("count", (count) => counts.push(count));
		store.on("label", (label) => labels.push(label));
		store.set("count", 1);
		store.set("count", 1);
		store.set("count", 2);

		expect(store.get("count")).toBe(2);
		expect(counts).toEqual([1, 2]);
		expect(labels).toEqual([]);
	});

	it("drops a listener after it unsubscribes", () => {
		const store = createStateStore({ count: 0 });
		const counts: number[] = [];
		const stop = store.on("count", (count) => counts.push(count));

		store.set("count", 1);
		stop();
		store.set("count", 2);

		expect(counts).toEqual([1]);
	});
});
