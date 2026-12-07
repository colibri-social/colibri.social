import { afterEach, describe, expect, it, vi } from "vitest";
import {
	armSharedFrames,
	releaseSharedFrames,
	type SharedFrameHost,
	sharedFrame,
	sharedFrameSize,
	sharedFramesGeneration,
	sharedLayoutOf,
} from "./shared-frames";

const LAYOUT = { kind: "colibri-screen-frames", width: 4, height: 2, slots: 3 };

const createHost = () => {
	const listeners: ((event: Event) => void)[] = [];

	const host: SharedFrameHost = {
		addEventListener: vi.fn((_type, listener) => {
			listeners.push(listener);
		}),
		releaseBuffer: vi.fn(),
	};

	const post = (additionalData: unknown, buffer: ArrayBuffer) => {
		const event = Object.assign(new Event("sharedbufferreceived"), {
			additionalData,
			getBuffer: () => buffer,
		});

		for (const listener of listeners) listener(event);
	};

	return { host, post };
};

const create = vi.fn((data: Uint8Array, init: VideoFrameBufferInit) => {
	return { data, init } as unknown as VideoFrame;
});

afterEach(() => {
	releaseSharedFrames();
	create.mockClear();
});

describe("sharedLayoutOf", () => {
	it("reads the layout the native side posts", () => {
		expect(sharedLayoutOf(LAYOUT)).toEqual({ width: 4, height: 2, slots: 3 });
	});

	it("ignores buffers posted for anything else", () => {
		expect(sharedLayoutOf({ ...LAYOUT, kind: "other" })).toBeNull();
		expect(sharedLayoutOf({ ...LAYOUT, width: 0 })).toBeNull();
		expect(sharedLayoutOf({ ...LAYOUT, slots: 1.5 })).toBeNull();
		expect(sharedLayoutOf(null)).toBeNull();
		expect(sharedLayoutOf("text")).toBeNull();
	});
});

describe("shared frames", () => {
	it("is unavailable without a host", () => {
		expect(armSharedFrames(null)).toBe(false);
	});

	it("listens once per host", () => {
		const { host } = createHost();

		expect(armSharedFrames(host)).toBe(true);
		expect(armSharedFrames(host)).toBe(true);
		expect(host.addEventListener).toHaveBeenCalledTimes(1);
	});

	it("builds an NV12 frame over the announced slot", () => {
		const { host, post } = createHost();
		const size = sharedFrameSize({ width: 4, height: 2, slots: 3 });
		const buffer = new ArrayBuffer(size * 3);

		armSharedFrames(host);
		post(LAYOUT, buffer);

		sharedFrame(2, 5_000, create);

		const [data, init] = create.mock.calls[0] as [
			Uint8Array,
			VideoFrameBufferInit,
		];

		expect(size).toBe(12);
		expect(data.buffer).toBe(buffer);
		expect(data.byteOffset).toBe(24);
		expect(data.byteLength).toBe(12);

		expect(init).toMatchObject({
			format: "NV12",
			codedWidth: 4,
			codedHeight: 2,
			timestamp: 5_000,
		});
	});

	it("yields nothing before a buffer arrives or for a slot outside it", () => {
		const { host, post } = createHost();

		armSharedFrames(host);

		expect(sharedFrame(0, 0, create)).toBeNull();

		post(LAYOUT, new ArrayBuffer(24));

		expect(sharedFrame(3, 0, create)).toBeNull();
		expect(sharedFrame(2, 0, create)).toBeNull();
		expect(sharedFrame(-1, 0, create)).toBeNull();
		expect(sharedFrame(1, 0, create)).not.toBeNull();
	});

	it("releases the previous buffer when a new one arrives", () => {
		const { host, post } = createHost();
		const first = new ArrayBuffer(36);

		armSharedFrames(host);
		post(LAYOUT, first);
		post(LAYOUT, new ArrayBuffer(36));

		expect(host.releaseBuffer).toHaveBeenCalledTimes(1);
		expect(host.releaseBuffer).toHaveBeenCalledWith(first);
	});

	it("lets only the current share release the buffer", () => {
		const { host, post } = createHost();

		armSharedFrames(host);
		post(LAYOUT, new ArrayBuffer(36));

		const earlier = sharedFramesGeneration();
		const current = new ArrayBuffer(36);

		post(LAYOUT, current);
		vi.mocked(host.releaseBuffer).mockClear();

		releaseSharedFrames(earlier);

		expect(host.releaseBuffer).not.toHaveBeenCalled();
		expect(sharedFrame(0, 0, create)).not.toBeNull();

		releaseSharedFrames(sharedFramesGeneration());

		expect(host.releaseBuffer).toHaveBeenCalledWith(current);
		expect(sharedFrame(0, 0, create)).toBeNull();
	});
});
