import { describe, expect, it } from "vitest";
import { parseImage } from "./strip";

const bytesOf = (text: string) => {
	return [...text].map((char) => char.charCodeAt(0));
};

const textOf = (bytes: Uint8Array) => {
	return String.fromCharCode(...bytes);
};

const u32be = (value: number) => {
	return [
		(value >>> 24) & 0xff,
		(value >>> 16) & 0xff,
		(value >>> 8) & 0xff,
		value & 0xff,
	];
};

const u32le = (value: number) => {
	return u32be(value).reverse();
};

const exif = (orientation: number) => {
	return [
		...bytesOf("MM\0*"),
		...u32be(8),
		0,
		1,
		0x01,
		0x12,
		0,
		3,
		...u32be(1),
		0,
		orientation,
		0,
		0,
		...u32be(0),
	];
};

const png = (chunks: [string, number[]][]) => {
	return new Uint8Array([
		0x89,
		0x50,
		0x4e,
		0x47,
		0x0d,
		0x0a,
		0x1a,
		0x0a,
		...chunks.flatMap(([type, data]) => [
			...u32be(data.length),
			...bytesOf(type),
			...data,
			...u32be(0),
		]),
	]);
};

const webp = (chunks: [string, number[]][]) => {
	const body = chunks.flatMap(([type, data]) => [
		...bytesOf(type),
		...u32le(data.length),
		...data,
		...(data.length % 2 ? [0] : []),
	]);

	return new Uint8Array([
		...bytesOf("RIFF"),
		...u32le(body.length + 4),
		...bytesOf("WEBP"),
		...body,
	]);
};

const gifFrame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0];

const gif = (frames: number) => {
	return new Uint8Array([
		...bytesOf("GIF89a"),
		1,
		0,
		1,
		0,
		0,
		0,
		0,
		0x21,
		0xfe,
		3,
		...bytesOf("gps"),
		0,
		0x21,
		0xff,
		11,
		...bytesOf("NETSCAPE2.0"),
		3,
		1,
		0,
		0,
		0,
		0x21,
		0xff,
		11,
		...bytesOf("XMP DataXMP"),
		2,
		1,
		2,
		0,
		...Array.from({ length: frames }, () => gifFrame).flat(),
		0x3b,
	]);
};

describe("PNG", () => {
	it("drops text, time and EXIF chunks and keeps the rest", () => {
		const parsed = parseImage(
			png([
				["IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]],
				["tEXt", bytesOf("Author\0me")],
				["eXIf", exif(1)],
				["tIME", [7, 234, 1, 1, 0, 0, 0]],
				["IDAT", [1, 2, 3]],
				["IEND", []],
			]),
			"image/png",
		);

		const text = textOf(parsed?.stripped ?? new Uint8Array());

		expect(text).toContain("IHDR");
		expect(text).toContain("IDAT");
		expect(text).toContain("IEND");
		expect(text).not.toContain("tEXt");
		expect(text).not.toContain("eXIf");
		expect(text).not.toContain("tIME");
		expect(parsed?.traits).toEqual({ animated: false, rotated: false });
	});

	it("reports animation and rotation", () => {
		const parsed = parseImage(
			png([
				["IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]],
				["acTL", [0, 0, 0, 2, 0, 0, 0, 0]],
				["eXIf", exif(6)],
				["IEND", []],
			]),
			"image/png",
		);

		expect(parsed?.traits).toEqual({ animated: true, rotated: true });
	});

	it("refuses a truncated file", () => {
		const whole = png([
			["IDAT", [1, 2, 3, 4]],
			["IEND", []],
		]);

		expect(parseImage(whole.subarray(0, 14), "image/png")).toBeUndefined();
	});
});

describe("WebP", () => {
	it("drops EXIF and XMP and clears their flags", () => {
		const parsed = parseImage(
			webp([
				["VP8X", [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
				["VP8 ", [1, 2, 3]],
				["EXIF", exif(1)],
				["XMP ", bytesOf("<x:xmpmeta/>")],
			]),
			"image/webp",
		);

		const stripped = parsed?.stripped ?? new Uint8Array();
		const view = new DataView(stripped.buffer);

		expect(textOf(stripped)).not.toContain("EXIF");
		expect(textOf(stripped)).not.toContain("XMP ");
		expect(stripped[20]).toBe(0);
		expect(view.getUint32(4, true)).toBe(stripped.length - 8);
	});

	it("reports animation from the VP8X flag", () => {
		const parsed = parseImage(
			webp([
				["VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
				["ANMF", [1, 2]],
			]),
			"image/webp",
		);

		expect(parsed?.traits.animated).toBe(true);
	});
});

describe("GIF", () => {
	it("drops comments and foreign application blocks and keeps the loop", () => {
		const parsed = parseImage(gif(2), "image/gif");
		const text = textOf(parsed?.stripped ?? new Uint8Array());

		expect(text).toContain("NETSCAPE2.0");
		expect(text).not.toContain("gps");
		expect(text).not.toContain("XMP DataXMP");
		expect(parsed?.traits.animated).toBe(true);
	});

	it("treats a single frame as still", () => {
		expect(parseImage(gif(1), "image/gif")?.traits.animated).toBe(false);
	});
});
