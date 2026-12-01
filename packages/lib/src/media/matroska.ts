export type DiscardPaddingHazard = {
	offset: number;
	length: number;
};

export type MatroskaScanOptions = {
	stopAtFirst?: boolean;
};

type ElementSize = {
	value: number;
	unknown: boolean;
};

const EBML_HEADER = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const CLUSTER = 0x1f43b675;
const BLOCK_GROUP = 0xa0;
const DISCARD_PADDING = 0x75a2;
const VOID = 0xec;
const MAX_VOID_PAYLOAD = 0x7e;

const CONTAINERS: ReadonlySet<number> = new Set([
	SEGMENT,
	CLUSTER,
	BLOCK_GROUP,
]);

class ByteReader {
	private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
	private chunk: Uint8Array = new Uint8Array(0);
	private index = 0;
	private finished = false;

	position = 0;

	constructor(reader: ReadableStreamDefaultReader<Uint8Array>) {
		this.reader = reader;
	}

	private fill = async () => {
		while (this.index >= this.chunk.length) {
			if (this.finished) return false;

			const next = await this.reader.read();

			if (next.done) {
				this.finished = true;

				return false;
			}

			this.chunk = next.value;
			this.index = 0;
		}

		return true;
	};

	byte = async () => {
		if (!(await this.fill())) return undefined;

		this.position += 1;

		return this.chunk[this.index++];
	};

	skip = async (count: number) => {
		let left = count;

		while (left > 0) {
			if (!(await this.fill())) return false;

			const taken = Math.min(left, this.chunk.length - this.index);

			this.index += taken;
			this.position += taken;
			left -= taken;
		}

		return true;
	};
}

const vintLength = (first: number) => {
	for (let length = 1; length <= 8; length += 1) {
		if (first & (0x100 >> length)) return length;
	}

	return undefined;
};

const readId = async (reader: ByteReader) => {
	const first = await reader.byte();

	if (first === undefined) return undefined;

	const length = vintLength(first);

	if (!length || length > 4) return undefined;

	let id = first;

	for (let index = 1; index < length; index += 1) {
		const next = await reader.byte();

		if (next === undefined) return undefined;

		id = id * 0x100 + next;
	}

	return id;
};

const readSize = async (
	reader: ByteReader,
): Promise<ElementSize | undefined> => {
	const first = await reader.byte();

	if (first === undefined) return undefined;

	const length = vintLength(first);

	if (!length) return undefined;

	const marker = 0x100 >> length;
	const head = first & (marker - 1);
	let value = head;
	let unknown = head === marker - 1;

	for (let index = 1; index < length; index += 1) {
		const next = await reader.byte();

		if (next === undefined) return undefined;

		value = value * 0x100 + next;
		unknown &&= next === 0xff;
	}

	return { value, unknown };
};

export const scanMatroska = async (
	stream: ReadableStream<Uint8Array>,
	options: MatroskaScanOptions = {},
): Promise<DiscardPaddingHazard[]> => {
	const streamReader = stream.getReader();
	const reader = new ByteReader(streamReader);
	const hazards: DiscardPaddingHazard[] = [];

	try {
		while (true) {
			const start = reader.position;
			const id = await readId(reader);

			if (id === undefined) break;
			if (start === 0 && id !== EBML_HEADER) break;

			const size = await readSize(reader);

			if (!size) break;
			if (CONTAINERS.has(id)) continue;
			if (size.unknown) break;

			if (id !== DISCARD_PADDING || size.value === 0 || size.value > 8) {
				if (!(await reader.skip(size.value))) break;

				continue;
			}

			const headerLength = reader.position - start;
			const first = await reader.byte();

			if (first === undefined) break;

			if (first & 0x80) {
				hazards.push({ offset: start, length: headerLength + size.value });

				if (options.stopAtFirst) break;
			}

			if (!(await reader.skip(size.value - 1))) break;
		}
	} finally {
		await streamReader.cancel().catch(() => undefined);
	}

	return hazards;
};

export const neutralizeMatroska = (
	bytes: Uint8Array,
	hazards: readonly DiscardPaddingHazard[],
) => {
	const patched = bytes.slice();

	for (const hazard of hazards) {
		const payload = hazard.length - 2;

		if (payload < 0 || payload > MAX_VOID_PAYLOAD) continue;
		if (hazard.offset + hazard.length > patched.length) continue;

		patched.fill(0, hazard.offset, hazard.offset + hazard.length);
		patched[hazard.offset] = VOID;
		patched[hazard.offset + 1] = 0x80 | payload;
	}

	return patched;
};
