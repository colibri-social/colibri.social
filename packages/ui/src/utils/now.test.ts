import { createRoot } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("solid-js", async () => {
	// @ts-expect-error
	return await import("solid-js/dist/solid.js");
});

const fakeDocument = () => {
	const target = new EventTarget();

	return Object.assign(target, { visibilityState: "visible" });
};

describe("useToday", () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: new Date(2026, 11, 1, 23, 50) });
		vi.stubGlobal("document", fakeDocument());
		vi.resetModules();
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("moves to the next day after local midnight", async () => {
		const { useToday } = await import("./now");

		await createRoot(async (dispose) => {
			const today = useToday();

			expect(today().getDate()).toBe(1);

			await vi.advanceTimersByTimeAsync(9 * 60_000);
			expect(today().getDate()).toBe(1);

			await vi.advanceTimersByTimeAsync(2 * 60_000);
			expect(today().getDate()).toBe(2);

			dispose();
		});
	});

	it("catches up when the page becomes visible again", async () => {
		const { useToday } = await import("./now");

		createRoot((dispose) => {
			const today = useToday();

			vi.setSystemTime(new Date(2026, 11, 2, 8, 0));
			expect(today().getDate()).toBe(1);

			document.dispatchEvent(new Event("visibilitychange"));
			expect(today().getDate()).toBe(2);

			dispose();
		});
	});
});
