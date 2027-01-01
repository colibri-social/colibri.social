import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLoopTimer } from "./loop-timer";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("createLoopTimer", () => {
	it("leaves time spent on hold out of the duration", () => {
		const onEnd = vi.fn();
		const timer = createLoopTimer(onEnd);

		timer.enterRound(["a.gif"]);
		timer.run(1000);
		vi.advanceTimersByTime(400);
		timer.hold();
		vi.advanceTimersByTime(5000);
		expect(onEnd).not.toHaveBeenCalled();

		timer.enterRound(["a.gif"]);
		timer.run(1000);
		vi.advanceTimersByTime(599);
		expect(onEnd).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(onEnd).toHaveBeenCalledTimes(1);
	});

	it("starts over when the round changes", () => {
		const onEnd = vi.fn();
		const timer = createLoopTimer(onEnd);

		timer.enterRound(["a.gif", 1]);
		timer.run(1000);
		vi.advanceTimersByTime(900);

		timer.enterRound(["b.gif", 1]);
		timer.run(1000);
		vi.advanceTimersByTime(999);
		expect(onEnd).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(onEnd).toHaveBeenCalledTimes(1);
	});

	it("plays the full duration again after it ended", () => {
		const onEnd = vi.fn();
		const timer = createLoopTimer(onEnd);

		timer.enterRound(["a.gif"]);
		timer.run(1000);
		vi.advanceTimersByTime(1000);
		timer.hold();

		timer.run(1000);
		vi.advanceTimersByTime(999);
		expect(onEnd).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(1);
		expect(onEnd).toHaveBeenCalledTimes(2);
	});
});
