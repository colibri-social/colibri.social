import { describe, expect, it, vi } from "vitest";
import {
	AV_SYNC_MAX_HOLD_MS,
	AV_SYNC_MIN_SAMPLES,
	AV_SYNC_WINDOW_MS,
	createAvSync,
} from "./av-sync";

const clock = () => {
	let time = 0;

	return {
		now: () => time,
		advance: (ms: number) => {
			time += ms;
		},
	};
};

const feed = (
	sync: ReturnType<typeof createAvSync>,
	videoLag: number,
	audioLag: number,
	count = AV_SYNC_MIN_SAMPLES,
) => {
	for (let index = 0; index < count; index += 1) {
		sync.video(videoLag);
		sync.audio(audioLag);
	}
};

describe("createAvSync", () => {
	it("holds the sound by how far the picture trails it", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, now: clock().now });

		feed(sync, 95, 15);

		expect(onHold).toHaveBeenLastCalledWith(80);

		expect(sync.reading()).toEqual({
			videoLagMs: 95,
			audioLagMs: 15,
			holdMs: 80,
		});
	});

	it("waits for enough samples before holding", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, now: clock().now });

		feed(sync, 95, 15, AV_SYNC_MIN_SAMPLES - 1);

		expect(onHold).not.toHaveBeenCalled();
		expect(sync.reading().videoLagMs).toBeNull();
	});

	it("ignores a stray slow frame", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, now: clock().now });

		feed(sync, 60, 10);
		sync.video(900);
		sync.audio(10);

		expect(sync.reading().holdMs).toBe(50);
	});

	it("never holds when the sound already trails the picture", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, now: clock().now });

		feed(sync, 10, 60);

		expect(onHold).not.toHaveBeenCalled();
		expect(sync.reading().holdMs).toBe(0);
	});

	it("caps the hold", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, now: clock().now });

		feed(sync, 2_000, 0);

		expect(sync.reading().holdMs).toBe(AV_SYNC_MAX_HOLD_MS);
	});

	it("leaves the hold alone for small changes", () => {
		const onHold = vi.fn();
		const time = clock();
		const sync = createAvSync({ onHold, now: time.now });

		feed(sync, 90, 10);
		time.advance(AV_SYNC_WINDOW_MS + 1);
		feed(sync, 100, 10);

		expect(onHold).toHaveBeenCalledTimes(1);
		expect(sync.reading().holdMs).toBe(80);

		time.advance(AV_SYNC_WINDOW_MS + 1);
		feed(sync, 130, 10);

		expect(onHold).toHaveBeenLastCalledWith(120);
	});

	it("uses a fixed picture lag when the picture has no capture stamps", () => {
		const onHold = vi.fn();
		const sync = createAvSync({ onHold, fixedVideoLagMs: 0, now: clock().now });

		for (let index = 0; index < AV_SYNC_MIN_SAMPLES; index += 1) {
			sync.audio(40);
		}

		expect(sync.reading()).toEqual({
			videoLagMs: 0,
			audioLagMs: 40,
			holdMs: 0,
		});
	});
});
