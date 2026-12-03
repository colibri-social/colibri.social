import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { missingVideoCodec, playableType } from "./codec-support";

let playable = new Set<string>();

beforeAll(() => {
	Object.assign(globalThis, {
		document: {
			createElement: () => ({
				canPlayType: (type: string) => (playable.has(type) ? "maybe" : ""),
			}),
		},
	});
});

afterAll(() => {
	Reflect.deleteProperty(globalThis, "document");
});

const H264 = 'video/mp4; codecs="avc1.42E01E"';

describe("missingVideoCodec", () => {
	it("reports nothing missing when the runtime decodes H.264", () => {
		playable = new Set([H264]);

		expect(missingVideoCodec("video/mp4")).toBe(false);
		expect(missingVideoCodec(undefined)).toBe(false);
	});

	it("flags MP4 and QuickTime videos without H.264 support", () => {
		playable = new Set();

		expect(missingVideoCodec("video/mp4")).toBe(true);
		expect(missingVideoCodec("video/quicktime")).toBe(true);
		expect(missingVideoCodec("VIDEO/MP4; codecs=avc1")).toBe(true);
		expect(missingVideoCodec(undefined)).toBe(true);
	});

	it("leaves WebM alone without H.264 support", () => {
		playable = new Set();

		expect(missingVideoCodec("video/webm")).toBe(false);
	});
});

describe("playableType", () => {
	it("keeps only types the runtime can play", () => {
		playable = new Set(["video/webm"]);

		expect(playableType("video/webm")).toBe("video/webm");
		expect(playableType("video/mp4")).toBeUndefined();
		expect(playableType(undefined)).toBeUndefined();
	});
});
