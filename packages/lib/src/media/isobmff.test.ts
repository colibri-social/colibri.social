import { describe, expect, it } from "vitest";
import { avifAnimation, stripAvifMetadata } from "./isobmff.js";

const ascii = (text: string) => {
	return [...text].map((char) => char.charCodeAt(0));
};

const u16 = (value: number) => {
	return [(value >> 8) & 0xff, value & 0xff];
};

const u32 = (value: number) => {
	return [...u16(value >>> 16), ...u16(value & 0xffff)];
};

const box = (type: string, ...parts: number[][]) => {
	const data = parts.flat();

	return [...u32(data.length + 8), ...ascii(type), ...data];
};

const fullBox = (type: string, ...parts: number[][]) => {
	return box(type, u32(0), ...parts);
};

const ftyp = (major: string, ...compatible: string[]) => {
	return box("ftyp", ascii(major), u32(0), ...compatible.map(ascii));
};

const handler = (type: string) => {
	return fullBox("hdlr", u32(0), ascii(type), Array(13).fill(0));
};

const track = (
	times: [count: number, delta: number][],
	options: { kind?: string; extra?: number[] } = {},
) => {
	return box(
		"trak",
		options.extra ?? [],
		box(
			"mdia",
			fullBox("mdhd", u32(0), u32(0), u32(50), u32(0), u32(0)),
			handler(options.kind ?? "pict"),
			box(
				"minf",
				box(
					"stbl",
					fullBox(
						"stts",
						u32(times.length),
						...times.map(([count, delta]) => [...u32(count), ...u32(delta)]),
					),
				),
			),
		),
	);
};

const EXIF = ascii("exif: 52.5N 13.4E");
const XMP = ascii("<x:xmpmeta/>");
const PIXELS = ascii("pixels");

const infe = (id: number, type: string, tail: number[] = []) => {
	return box("infe", [2, 0, 0, 0], u16(id), u16(0), ascii(type), [0], tail);
};

const meta = (exifAt: number, options: { located?: boolean } = {}) => {
	const items: [number, number, number][] = [
		[2, exifAt, EXIF.length],
		[3, exifAt + EXIF.length, XMP.length],
	];

	const located = options.located === false ? [] : items;

	return fullBox(
		"meta",
		handler("pict"),
		fullBox(
			"iloc",
			[0x44, 0],
			u16(located.length),
			...located.map(([id, offset, length]) => [
				...u16(id),
				...u16(0),
				...u16(1),
				...u32(offset),
				...u32(length),
			]),
		),
		fullBox(
			"iinf",
			u16(3),
			infe(1, "av01"),
			infe(2, "Exif"),
			infe(3, "mime", [...ascii("application/rdf+xml"), 0]),
		),
	);
};

const HEADER = ftyp("avis", "avif", "avis");

const withMetadata = (place: "file" | "track") => {
	const build = (exifAt: number) => {
		const items = meta(exifAt);

		return [
			...HEADER,
			...(place === "file" ? items : []),
			...box(
				"moov",
				track([[3, 10]], place === "track" ? { extra: items } : {}),
				box("udta", ascii("somewhere")),
			),
		];
	};

	const exifAt = build(0).length + 8;

	return new Uint8Array([...build(exifAt), ...box("mdat", EXIF, XMP, PIXELS)]);
};

const textOf = (bytes: Uint8Array | undefined) => {
	return String.fromCharCode(...(bytes ?? []));
};

describe("avifAnimation", () => {
	it("counts frames and sums their durations", () => {
		const file = [
			...HEADER,
			...box(
				"moov",
				track([
					[2, 5],
					[1, 10],
				]),
			),
		];

		expect(avifAnimation(new Uint8Array(file))).toEqual({
			frames: 3,
			loopMs: 400,
		});
	});

	it("recognizes the sequence brand among the compatible brands", () => {
		const file = [
			...ftyp("avif", "mif1", "avis"),
			...box("moov", track([[2, 5]])),
		];

		expect(avifAnimation(new Uint8Array(file))?.frames).toBe(2);
	});

	it("skips tracks that hold no picture", () => {
		const file = [
			...HEADER,
			...box("moov", track([[9, 5]], { kind: "auxv" }), track([[2, 5]])),
		];

		expect(avifAnimation(new Uint8Array(file))?.frames).toBe(2);
	});

	it("treats still, single-frame, and foreign files as still", () => {
		const still = [...ftyp("avif", "mif1"), ...box("mdat", PIXELS)];
		const single = [...HEADER, ...box("moov", track([[1, 5]]))];
		const video = [...ftyp("isom", "mp42"), ...box("moov", track([[9, 5]]))];

		for (const file of [still, single, video, []]) {
			expect(avifAnimation(new Uint8Array(file))).toBeUndefined();
		}
	});

	it("refuses a truncated file", () => {
		const whole = withMetadata("file");

		for (let length = 0; length < whole.length; length++) {
			expect(() => avifAnimation(whole.subarray(0, length))).not.toThrow();
		}

		expect(avifAnimation(whole.subarray(0, -1))).toBeUndefined();
	});
});

describe("stripAvifMetadata", () => {
	it.each([
		"file",
		"track",
	] as const)("clears EXIF, XMP, and user data on the %s level", (place) => {
		const original = withMetadata(place);
		const stripped = stripAvifMetadata(original);
		const text = textOf(stripped);

		expect(stripped?.length).toBe(original.length);
		expect(text).toContain("pixels");
		expect(text).toContain("av01");

		for (const gone of ["Exif", "exif", "mime", "xmpmeta", "somewhere"]) {
			expect(text).not.toContain(gone);
		}

		expect(avifAnimation(stripped ?? original)?.frames).toBe(3);
		expect(textOf(original)).toContain("exif");
	});

	it("refuses metadata it cannot locate", () => {
		const file = [...HEADER, ...meta(0, { located: false })];

		expect(stripAvifMetadata(new Uint8Array(file))).toBeUndefined();
	});

	it("refuses metadata that lies outside the file", () => {
		const file = [...HEADER, ...meta(100_000)];

		expect(stripAvifMetadata(new Uint8Array(file))).toBeUndefined();
	});
});
