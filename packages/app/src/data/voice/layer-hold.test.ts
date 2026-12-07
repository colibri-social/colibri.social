import { describe, expect, it } from "vitest";
import {
	heldLayerOf,
	INITIAL_LAYER_HOLD,
	LAYER_HOLD_MS,
	type LayerHold,
	MAX_LAYER_HOLD_MS,
	stepLayerHold,
} from "./layer-hold";

const feed = (
	hold: LayerHold,
	heights: readonly number[],
	start: number,
	stepMs = 2_000,
): { hold: LayerHold; now: number } => {
	let next = hold;
	let now = start;

	for (const height of heights) {
		next = stepLayerHold(next, { height, preferredLayer: 1, now });
		now += stepMs;
	}

	return { hold: next, now };
};

describe("stepLayerHold", () => {
	it("ignores a single drop from the top layer", () => {
		const { hold, now } = feed(INITIAL_LAYER_HOLD, [1080, 540, 1080], 0);

		expect(heldLayerOf(hold, now)).toBeUndefined();
	});

	it("holds the lower layer after two drops within a minute", () => {
		const { hold, now } = feed(INITIAL_LAYER_HOLD, [1080, 540, 1080, 540], 0);

		expect(heldLayerOf(hold, now)).toBe(0);
		expect(heldLayerOf(hold, now + LAYER_HOLD_MS)).toBeUndefined();
	});

	it("forgets drops that lie more than a minute apart", () => {
		const first = feed(INITIAL_LAYER_HOLD, [1080, 540, 1080], 0);
		const second = feed(first.hold, [1080, 540], 90_000);

		expect(heldLayerOf(second.hold, second.now)).toBeUndefined();
	});

	it("does not treat a motion mode step as a drop", () => {
		const { hold, now } = feed(
			INITIAL_LAYER_HOLD,
			[1440, 1080, 1440, 1080, 1440, 1080],
			0,
		);

		expect(heldLayerOf(hold, now)).toBeUndefined();
	});

	it("ignores height changes on the lowest layer", () => {
		let hold = INITIAL_LAYER_HOLD;

		for (const [index, height] of [1080, 540, 1080, 540].entries()) {
			hold = stepLayerHold(hold, {
				height,
				preferredLayer: 0,
				now: index * 2_000,
			});
		}

		expect(heldLayerOf(hold, 8_000)).toBeUndefined();
	});

	it("holds twice as long when the retry fails", () => {
		const first = feed(INITIAL_LAYER_HOLD, [1080, 540, 1080, 540], 0);
		const releaseAt = first.hold.heldUntil;
		const retry = feed(first.hold, [1080, 540], releaseAt + 2_000);

		expect(retry.hold.heldUntil - (releaseAt + 4_000)).toBe(LAYER_HOLD_MS * 2);
		expect(heldLayerOf(retry.hold, retry.now)).toBe(0);
	});

	it("caps the hold at sixteen minutes", () => {
		let hold = INITIAL_LAYER_HOLD;
		let now = 0;

		for (let round = 0; round < 8; round += 1) {
			const dropped = feed(hold, [1080, 540, 1080, 540], now);
			const start = dropped.now - 2_000;

			expect(dropped.hold.heldUntil - start).toBeLessThanOrEqual(
				MAX_LAYER_HOLD_MS,
			);

			hold = dropped.hold;
			now = hold.heldUntil + 2_000;
		}

		expect(hold.holdMs).toBe(MAX_LAYER_HOLD_MS);
	});

	it("returns to the short hold after five stable minutes", () => {
		const first = feed(INITIAL_LAYER_HOLD, [1080, 540, 1080, 540], 0);
		const releaseAt = first.hold.heldUntil;
		const stable = feed(first.hold, [1080, 1080], releaseAt + 300_000);

		expect(stable.hold.holdMs).toBe(LAYER_HOLD_MS);
	});
});
