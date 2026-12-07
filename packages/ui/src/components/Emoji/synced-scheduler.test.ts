import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ObserverCallback = (entries: IntersectionObserverEntry[]) => void;

let observerCallback: ObserverCallback | undefined;

const element = (parent?: Element) => {
	const self = {
		contains: (other: Element) => {
			let current: unknown = other;

			while (current) {
				if (current === self) return true;

				current = (current as { parent?: unknown }).parent;
			}

			return false;
		},
		parent,
	};

	return self as unknown as Element;
};

const intersect = (target: Element, isIntersecting: boolean) => {
	observerCallback?.([
		{ target, isIntersecting } as unknown as IntersectionObserverEntry,
	]);
};

const loadScheduler = async () => {
	vi.resetModules();

	return await import("./synced-scheduler");
};

const drawerEvery = (frameMs: number) => {
	const draws: number[] = [];

	return {
		draws,
		drawer: {
			visible: false,
			draw: (now: number) => draws.push(now),
			nextChange: (now: number) => (Math.floor(now / frameMs) + 1) * frameMs,
		},
	};
};

describe("synced animation scheduler", () => {
	beforeEach(() => {
		vi.useFakeTimers({ now: 0 });

		vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
			return setTimeout(() => callback(performance.now()), 16);
		});

		vi.stubGlobal("cancelAnimationFrame", (handle: number) => {
			clearTimeout(handle);
		});

		vi.stubGlobal(
			"IntersectionObserver",
			class {
				constructor(callback: ObserverCallback) {
					observerCallback = callback;
				}

				observe() {}
				unobserve() {}
			},
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		observerCallback = undefined;
	});

	it("wakes once per frame change", async () => {
		const { registerSyncedDrawer } = await loadScheduler();
		const canvas = element();
		const { draws, drawer } = drawerEvery(100);

		registerSyncedDrawer(canvas, drawer);
		intersect(canvas, true);
		vi.advanceTimersByTime(1_000);

		expect(draws.length).toBeGreaterThanOrEqual(10);
		expect(draws.length).toBeLessThanOrEqual(11);
	});

	it("stops while every drawer is offscreen", async () => {
		const { registerSyncedDrawer } = await loadScheduler();
		const canvas = element();
		const { draws, drawer } = drawerEvery(100);

		registerSyncedDrawer(canvas, drawer);
		intersect(canvas, true);
		vi.advanceTimersByTime(250);
		intersect(canvas, false);

		const drawn = draws.length;

		vi.advanceTimersByTime(1_000);

		expect(draws.length).toBe(drawn);
		expect(vi.getTimerCount()).toBe(0);
	});

	it("skips drawers inside a paused pane and resumes them", async () => {
		const { registerSyncedDrawer, setSyncedAnimationsPaused } =
			await loadScheduler();

		const pane = element();
		const canvas = element(pane);
		const { draws, drawer } = drawerEvery(100);

		registerSyncedDrawer(canvas, drawer);
		intersect(canvas, true);
		vi.advanceTimersByTime(250);
		setSyncedAnimationsPaused(pane, true);
		vi.advanceTimersByTime(200);

		const drawn = draws.length;

		vi.advanceTimersByTime(1_000);

		expect(draws.length).toBe(drawn);

		setSyncedAnimationsPaused(pane, false);
		vi.advanceTimersByTime(500);

		expect(draws.length).toBeGreaterThan(drawn);
	});
});
