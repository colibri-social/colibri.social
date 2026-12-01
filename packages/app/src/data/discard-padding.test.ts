import { scanMatroska } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import { withoutNegativeDiscardPadding } from "./discard-padding";

const EBML_HEADER = [0x1a, 0x45, 0xdf, 0xa3, 0x80];
const SEGMENT = [0x18, 0x53, 0x80, 0x67];
const CLUSTER = [0x1f, 0x43, 0xb6, 0x75];
const BLOCK_GROUP = [0xa0];

const webm = (padding: number[]) => {
	const group = [
		...BLOCK_GROUP,
		0x80 | (padding.length + 3),
		0x75,
		0xa2,
		0x80 | padding.length,
		...padding,
	];

	const cluster = [...CLUSTER, 0x80 | group.length, ...group];

	return Uint8Array.from([
		...EBML_HEADER,
		...SEGMENT,
		0x80 | cluster.length,
		...cluster,
	]);
};

describe("withoutNegativeDiscardPadding", () => {
	it("neutralizes negative DiscardPadding and keeps the file metadata", async () => {
		const file = new File([webm([0xfe, 0xba, 0x29, 0x49])], "clip.webm", {
			type: "video/webm",
			lastModified: 1234,
		});

		const cleaned = await withoutNegativeDiscardPadding(file);

		expect(cleaned).not.toBe(file);
		expect(cleaned.name).toBe("clip.webm");
		expect(cleaned.type).toBe("video/webm");
		expect(cleaned.lastModified).toBe(1234);
		expect(cleaned.size).toBe(file.size);
		expect(await scanMatroska(cleaned.stream())).toEqual([]);
	});

	it("returns the same file when there's nothing to change", async () => {
		const file = new File([webm([0x00, 0x10])], "clip.webm", {
			type: "video/webm",
		});

		expect(await withoutNegativeDiscardPadding(file)).toBe(file);
	});

	it("leaves other formats alone", async () => {
		const file = new File([Uint8Array.from([0, 0, 0, 0x20, 0x66])], "a.mp4", {
			type: "video/mp4",
		});

		expect(await withoutNegativeDiscardPadding(file)).toBe(file);
	});
});
