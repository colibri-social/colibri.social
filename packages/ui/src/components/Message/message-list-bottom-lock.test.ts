import { afterEach, describe, expect, it, vi } from "vitest";
import { createBottomLock } from "./message-list-bottom-lock";

const frames: FrameRequestCallback[] = [];

const flushFrame = () => {
	for (const callback of frames.splice(0)) callback(0);
};

vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
	frames.push(callback);

	return frames.length;
});

vi.stubGlobal("cancelAnimationFrame", () => {});

afterEach(() => {
	frames.length = 0;
});

describe("bottom lock", () => {
	it("restores scrolling when momentum is killed twice in one frame", () => {
		const element = { style: { overflowY: "" } } as HTMLElement;

		const lock = createBottomLock({
			scroller: () => element,
			stickToBottom: () => {},
			measureDistance: () => 0,
		});

		lock.killMomentum();
		lock.killMomentum();

		expect(element.style.overflowY).toBe("hidden");

		flushFrame();

		expect(element.style.overflowY).toBe("");
	});
});
