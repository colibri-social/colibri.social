import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createImageRetry } from "./image-retry";

vi.mock("solid-js", async () => {
	// @ts-expect-error
	return await import("solid-js/dist/solid.js");
});

const setup = () => {
	return createRoot((dispose) => {
		const [src, setSrc] = createSignal<string | undefined>("a.png");
		const retry = createImageRetry(src);

		return { ...retry, setSrc, dispose };
	});
};

describe("createImageRetry", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("retries twice with growing delays, then stays failed", () => {
		const retry = setup();

		retry.fail();
		expect(retry.failed()).toBe(true);

		vi.advanceTimersByTime(1_500);
		expect(retry.failed()).toBe(false);
		expect(retry.attempt()).toBe(1);

		retry.fail();
		vi.advanceTimersByTime(4_999);
		expect(retry.failed()).toBe(true);

		vi.advanceTimersByTime(1);
		expect(retry.failed()).toBe(false);
		expect(retry.attempt()).toBe(2);

		retry.fail();
		vi.advanceTimersByTime(60_000);
		expect(retry.failed()).toBe(true);
		expect(retry.attempt()).toBe(2);

		retry.dispose();
	});

	it("starts over when the source changes", () => {
		const retry = setup();

		retry.fail();
		vi.advanceTimersByTime(1_500);
		retry.fail();
		vi.advanceTimersByTime(5_000);
		retry.fail();
		expect(retry.failed()).toBe(true);

		retry.setSrc("b.png");
		expect(retry.failed()).toBe(false);
		expect(retry.attempt()).toBe(0);

		retry.fail();
		vi.advanceTimersByTime(1_500);
		expect(retry.failed()).toBe(false);
		expect(retry.attempt()).toBe(1);

		retry.dispose();
	});

	it("cancels a pending retry when the source changes", () => {
		const retry = setup();

		retry.fail();
		retry.setSrc("b.png");
		vi.advanceTimersByTime(1_500);
		expect(retry.attempt()).toBe(0);

		retry.dispose();
	});
});
