import { describe, expect, it } from "vitest";
import { neutralizeMatroska, scanMatroska } from "./matroska.js";

const UNKNOWN_SIZE = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];

const size = (length: number) => {
	if (length < 0x7f) return [0x80 | length];

	return [0x10, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff];
};

const element = (id: number[], ...children: number[][]) => {
	const payload = children.flat();

	return [...id, ...size(payload.length), ...payload];
};

const unsized = (id: number[], ...children: number[][]) => {
	return [...id, ...UNKNOWN_SIZE, ...children.flat()];
};

const ebmlHeader = element(
	[0x1a, 0x45, 0xdf, 0xa3],
	[0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d],
);

const timecode = element([0xe7], [0x00]);
const block = element([0xa1], [0x82, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03]);
const tracks = element([0x16, 0x54, 0xae, 0x6b], new Array(300).fill(0x11));

const padding = (...value: number[]) => {
	return element([0x75, 0xa2], value);
};

const blockGroup = (...extra: number[][]) => {
	return element([0xa0], block, element([0x9b], [0x15]), ...extra);
};

const file = (...clusterChildren: number[][]) => {
	return Uint8Array.from([
		...ebmlHeader,
		...element(
			[0x18, 0x53, 0x80, 0x67],
			tracks,
			element([0x1f, 0x43, 0xb6, 0x75], timecode, ...clusterChildren),
		),
	]);
};

const streamOf = (bytes: Uint8Array, chunkSize = bytes.length) => {
	return new ReadableStream<Uint8Array>({
		start: (controller) => {
			for (let offset = 0; offset < bytes.length; offset += chunkSize) {
				controller.enqueue(bytes.slice(offset, offset + chunkSize));
			}

			controller.close();
		},
	});
};

describe("scanMatroska", () => {
	it("finds negative DiscardPadding inside block groups", async () => {
		const bytes = file(
			blockGroup(padding(0xfe, 0xba, 0x29, 0x49)),
			blockGroup(),
			blockGroup(padding(0xff, 0xff, 0xae, 0x9f)),
		);

		const hazards = await scanMatroska(streamOf(bytes));

		expect(hazards).toHaveLength(2);

		for (const hazard of hazards) {
			expect([...bytes.slice(hazard.offset, hazard.offset + 3)]).toEqual([
				0x75, 0xa2, 0x84,
			]);

			expect(hazard.length).toBe(7);
		}
	});

	it("ignores positive DiscardPadding", async () => {
		const bytes = file(blockGroup(padding(0x00, 0x01, 0x45, 0x85)));

		expect(await scanMatroska(streamOf(bytes))).toEqual([]);
	});

	it("reads across one-byte chunks", async () => {
		const bytes = file(blockGroup(padding(0x80)));

		expect(await scanMatroska(streamOf(bytes, 1))).toHaveLength(1);
	});

	it("walks clusters with an unknown size", async () => {
		const bytes = Uint8Array.from([
			...ebmlHeader,
			...unsized(
				[0x18, 0x53, 0x80, 0x67],
				unsized([0x1f, 0x43, 0xb6, 0x75], timecode, blockGroup()),
				unsized([0x1f, 0x43, 0xb6, 0x75], timecode, blockGroup(padding(0xff))),
			),
		]);

		expect(await scanMatroska(streamOf(bytes))).toHaveLength(1);
	});

	it("stops at the first hazard when asked", async () => {
		const bytes = file(blockGroup(padding(0xff)), blockGroup(padding(0xff)));

		const hazards = await scanMatroska(streamOf(bytes), {
			stopAtFirst: true,
		});

		expect(hazards).toHaveLength(1);
	});

	it("returns nothing for files that aren't Matroska", async () => {
		const mp4 = Uint8Array.from([
			0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x75, 0xa2, 0x81, 0xff,
		]);

		expect(await scanMatroska(streamOf(mp4))).toEqual([]);
	});

	it("stops cleanly on truncated files", async () => {
		const bytes = file(blockGroup(padding(0xfe, 0xba, 0x29, 0x49)));

		expect(await scanMatroska(streamOf(bytes.slice(0, -6)))).toEqual([]);
	});
});

describe("neutralizeMatroska", () => {
	it("turns hazards into Void elements of the same length", async () => {
		const bytes = file(
			blockGroup(padding(0xfe, 0xba, 0x29, 0x49)),
			blockGroup(padding(0xff)),
		);

		const hazards = await scanMatroska(streamOf(bytes));
		const patched = neutralizeMatroska(bytes, hazards);

		expect(patched).toHaveLength(bytes.length);

		expect([
			...patched.slice(hazards[0]?.offset, (hazards[0]?.offset ?? 0) + 7),
		]).toEqual([0xec, 0x85, 0, 0, 0, 0, 0]);

		expect(await scanMatroska(streamOf(patched))).toEqual([]);
		expect(await scanMatroska(streamOf(bytes))).toHaveLength(2);
	});
});
