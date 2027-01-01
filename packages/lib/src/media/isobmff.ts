export type AvifAnimation = {
	frames: number;
	loopMs: number;
};

type Box = {
	type: string;
	start: number;
	data: number;
	end: number;
};

type Extent = {
	start: number;
	end: number;
};

type ItemEntry = {
	id: number;
	typeAt: number;
	type: string;
};

const BOX_HEADER = 8;
const FULL_BOX_HEADER = 4;
const BRAND_BYTES = 4;
const SEQUENCE_BRAND = "avis";
const IGNORED_ITEM = "skip";
const IGNORED_BOX = "free";
const FILE_OFFSETS = 0;
const ITEM_DATA_OFFSETS = 1;

const METADATA_ITEMS: ReadonlySet<string> = new Set(["Exif", "mime", "uri "]);
const METADATA_BOXES: ReadonlySet<string> = new Set(["udta", "uuid"]);

const viewOf = (bytes: Uint8Array) => {
	return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
};

const readType = (view: DataView, at: number) => {
	return String.fromCharCode(
		view.getUint8(at),
		view.getUint8(at + 1),
		view.getUint8(at + 2),
		view.getUint8(at + 3),
	);
};

const readSized = (view: DataView, at: number, size: number) => {
	if (size === 0) return 0;
	if (size === 4) return view.getUint32(at);
	if (size === 8) return Number(view.getBigUint64(at));

	throw new RangeError("unsupported field size");
};

const orUndefined = <T>(read: () => T): T | undefined => {
	try {
		return read();
	} catch (error) {
		if (error instanceof RangeError) return undefined;

		throw error;
	}
};

const readBox = (view: DataView, start: number, limit: number): Box => {
	const size = view.getUint32(start);
	const wide = size === 1;
	const data = start + BOX_HEADER + (wide ? 8 : 0);

	const length = wide
		? Number(view.getBigUint64(start + BOX_HEADER))
		: size || limit - start;

	const end = start + length;

	if (end < data || end > limit) throw new RangeError("box exceeds its parent");

	return { type: readType(view, start + 4), start, data, end };
};

const boxesIn = (view: DataView, from: number, limit: number) => {
	const boxes: Box[] = [];

	let offset = from;

	while (offset + BOX_HEADER <= limit) {
		const box = readBox(view, offset, limit);

		boxes.push(box);
		offset = box.end;
	}

	return boxes;
};

const childrenOf = (view: DataView, box: Box | undefined) => {
	return box ? boxesIn(view, box.data, box.end) : [];
};

const childOf = (view: DataView, box: Box | undefined, type: string) => {
	return childrenOf(view, box).find((child) => child.type === type);
};

const isSequence = (view: DataView, file: readonly Box[]) => {
	const header = file[0];

	if (header?.type !== "ftyp") return false;
	if (readType(view, header.data) === SEQUENCE_BRAND) return true;

	const compatible = header.data + 2 * BRAND_BYTES;

	for (let at = compatible; at + BRAND_BYTES <= header.end; at += BRAND_BYTES) {
		if (readType(view, at) === SEQUENCE_BRAND) return true;
	}

	return false;
};

const timescaleOf = (view: DataView, header: Box) => {
	const wide = view.getUint8(header.data) === 1;

	return view.getUint32(header.data + FULL_BOX_HEADER + (wide ? 16 : 8));
};

const timingOf = (view: DataView, media: Box): AvifAnimation | undefined => {
	const header = childOf(view, media, "mdhd");
	const samples = childOf(view, childOf(view, media, "minf"), "stbl");
	const times = childOf(view, samples, "stts");

	if (!header || !times) return undefined;

	const entries = view.getUint32(times.data + FULL_BOX_HEADER);

	let frames = 0;
	let duration = 0;

	for (let index = 0; index < entries; index++) {
		const at = times.data + FULL_BOX_HEADER + 4 + index * 8;
		const count = view.getUint32(at);

		frames += count;
		duration += count * view.getUint32(at + 4);
	}

	const timescale = timescaleOf(view, header);

	if (frames < 2 || !timescale) return undefined;

	return { frames, loopMs: (duration * 1000) / timescale };
};

const isPictureTrack = (view: DataView, media: Box) => {
	const handler = childOf(view, media, "hdlr");

	return (
		!!handler && readType(view, handler.data + FULL_BOX_HEADER + 4) === "pict"
	);
};

export const avifAnimation = (bytes: Uint8Array): AvifAnimation | undefined => {
	return orUndefined(() => {
		const view = viewOf(bytes);
		const file = boxesIn(view, 0, bytes.length);

		if (!isSequence(view, file)) return undefined;

		const movie = file.find((box) => box.type === "moov");

		for (const track of childrenOf(view, movie)) {
			if (track.type !== "trak") continue;

			const media = childOf(view, track, "mdia");

			if (media && isPictureTrack(view, media)) return timingOf(view, media);
		}

		return undefined;
	});
};

const itemEntries = (view: DataView, info: Box): ItemEntry[] => {
	const wideCount = view.getUint8(info.data) > 0;
	const first = info.data + FULL_BOX_HEADER + (wideCount ? 4 : 2);

	return boxesIn(view, first, info.end).map((entry) => {
		const version = view.getUint8(entry.data);

		if (entry.type !== "infe" || version < 2) {
			throw new RangeError("unsupported item entry");
		}

		const idAt = entry.data + FULL_BOX_HEADER;
		const wideId = version > 2;
		const typeAt = idAt + (wideId ? 4 : 2) + 2;

		return {
			id: wideId ? view.getUint32(idAt) : view.getUint16(idAt),
			typeAt,
			type: readType(view, typeAt),
		};
	});
};

const itemExtents = (
	view: DataView,
	locations: Box,
	itemData: Box | undefined,
) => {
	const version = view.getUint8(locations.data);
	const sizes = view.getUint16(locations.data + FULL_BOX_HEADER);
	const offsetSize = sizes >> 12;
	const lengthSize = (sizes >> 8) & 0x0f;
	const baseSize = (sizes >> 4) & 0x0f;
	const indexSize = version > 0 ? sizes & 0x0f : 0;
	const wide = version > 1;
	const extents = new Map<number, Extent[]>();

	let at = locations.data + FULL_BOX_HEADER + 2;

	const readId = () => {
		const value = wide ? view.getUint32(at) : view.getUint16(at);

		at += wide ? 4 : 2;

		return value;
	};

	const readField = (size: number) => {
		const value = readSized(view, at, size);

		at += size;

		return value;
	};

	const readShort = () => {
		const value = view.getUint16(at);

		at += 2;

		return value;
	};

	const originOf = (method: number) => {
		if (method === FILE_OFFSETS) return 0;
		if (method === ITEM_DATA_OFFSETS && itemData) return itemData.data;

		return undefined;
	};

	const items = readId();

	for (let item = 0; item < items; item++) {
		const id = readId();
		const origin = originOf(version > 0 ? readShort() & 0x0f : FILE_OFFSETS);
		const external = readShort() !== 0;
		const base = readField(baseSize);
		const count = readShort();
		const found: Extent[] = [];

		for (let index = 0; index < count; index++) {
			readField(indexSize);

			const offset = readField(offsetSize);
			const length = readField(lengthSize);

			if (origin === undefined || external || length === 0) continue;

			const start = origin + base + offset;

			found.push({ start, end: start + length });
		}

		if (found.length === count) extents.set(id, found);
	}

	return extents;
};

const writeType = (bytes: Uint8Array, at: number, type: string) => {
	for (let index = 0; index < type.length; index++) {
		bytes[at + index] = type.charCodeAt(index);
	}
};

const clearItems = (bytes: Uint8Array, view: DataView, meta: Box) => {
	const boxes = boxesIn(view, meta.data + FULL_BOX_HEADER, meta.end);
	const info = boxes.find((box) => box.type === "iinf");

	if (!info) return;

	const entries = itemEntries(view, info).filter((entry) =>
		METADATA_ITEMS.has(entry.type),
	);

	if (entries.length === 0) return;

	const locations = boxes.find((box) => box.type === "iloc");

	if (!locations) throw new RangeError("items have no locations");

	const itemData = boxes.find((box) => box.type === "idat");
	const extents = itemExtents(view, locations, itemData);

	for (const entry of entries) {
		const found = extents.get(entry.id);

		if (!found) throw new RangeError("metadata item has no location");

		for (const extent of found) {
			if (extent.end > bytes.length) {
				throw new RangeError("metadata item exceeds the file");
			}

			bytes.fill(0, extent.start, extent.end);
		}

		writeType(bytes, entry.typeAt, IGNORED_ITEM);
	}
};

const clearBoxes = (
	bytes: Uint8Array,
	view: DataView,
	boxes: readonly Box[],
) => {
	for (const box of boxes) {
		if (METADATA_BOXES.has(box.type)) {
			writeType(bytes, box.start + 4, IGNORED_BOX);
			bytes.fill(0, box.data, box.end);
		} else if (box.type === "meta") {
			clearItems(bytes, view, box);
		} else if (box.type === "moov" || box.type === "trak") {
			clearBoxes(bytes, view, childrenOf(view, box));
		}
	}
};

export const stripAvifMetadata = (
	bytes: Uint8Array,
): Uint8Array<ArrayBuffer> | undefined => {
	return orUndefined(() => {
		const stripped = new Uint8Array(bytes);
		const view = viewOf(stripped);

		clearBoxes(stripped, view, boxesIn(view, 0, stripped.length));

		return stripped;
	});
};
