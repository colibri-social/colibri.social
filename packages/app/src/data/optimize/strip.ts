import { avifAnimation, stripAvifMetadata } from "@colibri-social/lib/isobmff";

type ImageTraits = { animated: boolean; rotated: boolean };

type Parsed = { traits: ImageTraits; stripped: Uint8Array };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const PNG_METADATA_CHUNKS: ReadonlySet<string> = new Set([
	"tEXt",
	"iTXt",
	"zTXt",
	"eXIf",
	"tIME",
]);

const WEBP_METADATA_CHUNKS: ReadonlySet<string> = new Set(["EXIF", "XMP "]);
const WEBP_ANIMATION_FLAG = 0x02;
const WEBP_XMP_FLAG = 0x04;
const WEBP_EXIF_FLAG = 0x08;

const GIF_LOOP_EXTENSIONS: ReadonlySet<string> = new Set([
	"NETSCAPE2.0",
	"ANIMEXTS1.0",
]);

const EXIF_ORIENTATION_TAG = 0x0112;

const ascii = (bytes: Uint8Array, start: number, length: number) => {
	return String.fromCharCode(...bytes.subarray(start, start + length));
};

const concat = (parts: Uint8Array[]) => {
	const total = parts.reduce((sum, part) => sum + part.length, 0);
	const out = new Uint8Array(total);

	let offset = 0;

	for (const part of parts) {
		out.set(part, offset);
		offset += part.length;
	}

	return out;
};

const exifOrientation = (exif: Uint8Array) => {
	const tiff = ascii(exif, 0, 6) === "Exif\0\0" ? exif.subarray(6) : exif;

	if (tiff.length < 8) return undefined;

	const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
	const order = ascii(tiff, 0, 2);

	if (order !== "II" && order !== "MM") return undefined;

	const little = order === "II";
	const ifd = view.getUint32(4, little);

	if (ifd + 2 > tiff.length) return undefined;

	const count = view.getUint16(ifd, little);

	for (let entry = 0; entry < count; entry++) {
		const at = ifd + 2 + entry * 12;

		if (at + 12 > tiff.length) return undefined;

		if (view.getUint16(at, little) === EXIF_ORIENTATION_TAG) {
			return view.getUint16(at + 8, little);
		}
	}

	return 1;
};

const rotatedBy = (exif: Uint8Array | undefined) => {
	if (!exif) return false;

	return exifOrientation(exif) !== 1;
};

const parsePng = (bytes: Uint8Array): Parsed | undefined => {
	if (PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
		return undefined;
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const kept: Uint8Array[] = [bytes.subarray(0, 8)];

	let offset = 8;
	let animated = false;
	let ended = false;
	let exif: Uint8Array | undefined;

	while (offset + 12 <= bytes.length) {
		const length = view.getUint32(offset);
		const type = ascii(bytes, offset + 4, 4);
		const end = offset + 12 + length;

		if (end > bytes.length) return undefined;

		if (type === "acTL") animated = true;
		if (type === "eXIf") exif = bytes.subarray(offset + 8, offset + 8 + length);

		if (!PNG_METADATA_CHUNKS.has(type)) kept.push(bytes.subarray(offset, end));

		offset = end;

		if (type === "IEND") {
			ended = true;

			break;
		}
	}

	if (!ended) return undefined;

	return {
		traits: { animated, rotated: rotatedBy(exif) },
		stripped: concat(kept),
	};
};

const parseWebp = (bytes: Uint8Array): Parsed | undefined => {
	if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") {
		return undefined;
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const kept: Uint8Array[] = [];

	let offset = 12;
	let animated = false;
	let exif: Uint8Array | undefined;

	while (offset + 8 <= bytes.length) {
		const type = ascii(bytes, offset, 4);
		const length = view.getUint32(offset + 4, true);
		const end = offset + 8 + length + (length % 2);

		if (offset + 8 + length > bytes.length) return undefined;

		if (type === "ANIM") animated = true;
		if (type === "EXIF") exif = bytes.subarray(offset + 8, offset + 8 + length);

		if (type === "VP8X") {
			const chunk = bytes.slice(offset, Math.min(end, bytes.length));

			if (chunk[8] !== undefined) {
				if (chunk[8] & WEBP_ANIMATION_FLAG) animated = true;

				chunk[8] &= ~(WEBP_XMP_FLAG | WEBP_EXIF_FLAG);
			}

			kept.push(chunk);
		} else if (!WEBP_METADATA_CHUNKS.has(type)) {
			kept.push(bytes.subarray(offset, Math.min(end, bytes.length)));
		}

		offset = end;
	}

	if (offset < bytes.length) return undefined;

	const body = concat(kept);
	const header = new Uint8Array(12);
	const headerView = new DataView(header.buffer);

	header.set(bytes.subarray(0, 12));
	headerView.setUint32(4, body.length + 4, true);

	return {
		traits: { animated, rotated: rotatedBy(exif) },
		stripped: concat([header, body]),
	};
};

const skipSubBlocks = (bytes: Uint8Array, start: number) => {
	let offset = start;

	while (offset < bytes.length) {
		const size = bytes[offset] ?? 0;

		offset += 1 + size;

		if (size === 0) return offset;
	}

	return undefined;
};

const colorTableBytes = (flags: number) => {
	return flags & 0x80 ? 3 * 2 ** ((flags & 0x07) + 1) : 0;
};

const parseGif = (bytes: Uint8Array): Parsed | undefined => {
	if (!ascii(bytes, 0, 6).startsWith("GIF8")) return undefined;

	const headerEnd = 13 + colorTableBytes(bytes[10] ?? 0);
	const kept: Uint8Array[] = [bytes.subarray(0, headerEnd)];

	let offset = headerEnd;
	let frames = 0;

	while (offset < bytes.length) {
		const marker = bytes[offset];

		if (marker === 0x3b) {
			kept.push(bytes.subarray(offset, offset + 1));

			return {
				traits: { animated: frames > 1, rotated: false },
				stripped: concat(kept),
			};
		}

		if (marker === 0x21) {
			const label = bytes[offset + 1];
			const end = skipSubBlocks(bytes, offset + 2);

			if (end === undefined) return undefined;

			const application =
				label === 0xff ? ascii(bytes, offset + 3, bytes[offset + 2] ?? 0) : "";

			const dropped =
				label === 0xfe ||
				(label === 0xff && !GIF_LOOP_EXTENSIONS.has(application));

			if (!dropped) kept.push(bytes.subarray(offset, end));

			offset = end;

			continue;
		}

		if (marker === 0x2c) {
			const tableEnd = offset + 10 + colorTableBytes(bytes[offset + 9] ?? 0);
			const end = skipSubBlocks(bytes, tableEnd + 1);

			if (end === undefined) return undefined;

			frames += 1;
			kept.push(bytes.subarray(offset, end));
			offset = end;

			continue;
		}

		return undefined;
	}

	return undefined;
};

const parseAvif = (bytes: Uint8Array): Parsed | undefined => {
	if (!avifAnimation(bytes)) return undefined;

	const stripped = stripAvifMetadata(bytes);

	return stripped
		? { traits: { animated: true, rotated: false }, stripped }
		: undefined;
};

export const parseImage = (bytes: Uint8Array, type: string) => {
	if (type === "image/png") return parsePng(bytes);
	if (type === "image/webp") return parseWebp(bytes);
	if (type === "image/gif") return parseGif(bytes);
	if (type === "image/avif") return parseAvif(bytes);

	return undefined;
};
