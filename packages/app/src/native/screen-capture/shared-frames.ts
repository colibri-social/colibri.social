type SharedLayout = {
	width: number;
	height: number;
	slots: number;
};

type SharedBufferEvent = Event & {
	additionalData?: unknown;
	getBuffer: () => ArrayBuffer;
};

export type SharedFrameHost = {
	addEventListener: (type: string, listener: (event: Event) => void) => void;
	releaseBuffer: (buffer: ArrayBuffer) => void;
};

type FrameFactory = (
	data: Uint8Array,
	init: VideoFrameBufferInit,
) => VideoFrame;

const SCRIPT_KIND = "colibri-screen-frames";

export const SHARED_FRAME_MAX_AGE_MS = 60;

const COLOR_SPACE: VideoColorSpaceInit = {
	primaries: "bt709",
	transfer: "bt709",
	matrix: "bt709",
	fullRange: false,
};

let armedHost: SharedFrameHost | null = null;
let buffer: ArrayBuffer | null = null;
let layout: SharedLayout | null = null;
let generation = 0;

const positiveInteger = (value: unknown): value is number => {
	return typeof value === "number" && Number.isInteger(value) && value > 0;
};

export const sharedLayoutOf = (data: unknown): SharedLayout | null => {
	if (typeof data !== "object" || data === null) return null;

	const fields = data as Record<string, unknown>;
	const { width, height, slots } = fields;

	if (fields.kind !== SCRIPT_KIND) return null;

	if (
		!positiveInteger(width) ||
		!positiveInteger(height) ||
		!positiveInteger(slots)
	) {
		return null;
	}

	return { width, height, slots };
};

export const sharedFrameSize = (shape: SharedLayout): number => {
	return (shape.width * shape.height * 3) / 2;
};

const sharedFrameHost = (): SharedFrameHost | null => {
	const webview = (
		globalThis as { chrome?: { webview?: Partial<SharedFrameHost> } }
	).chrome?.webview;

	const usable =
		typeof webview?.releaseBuffer === "function" &&
		typeof webview.addEventListener === "function" &&
		typeof VideoFrame === "function";

	return usable ? (webview as SharedFrameHost) : null;
};

const receive = (event: Event) => {
	const shared = event as SharedBufferEvent;
	const next = sharedLayoutOf(shared.additionalData);

	if (!next) return;

	releaseSharedFrames();
	buffer = shared.getBuffer();
	layout = next;
	generation += 1;
};

export const sharedFramesGeneration = (): number => {
	return generation;
};

export const armSharedFrames = (
	host: SharedFrameHost | null = sharedFrameHost(),
): boolean => {
	if (!host) return false;

	if (armedHost !== host) {
		host.addEventListener("sharedbufferreceived", receive);
		armedHost = host;
	}

	return true;
};

export const releaseSharedFrames = (owner = generation): void => {
	if (owner !== generation) return;

	if (buffer) armedHost?.releaseBuffer(buffer);

	buffer = null;
	layout = null;
};

const createFrame: FrameFactory = (data, init) => {
	return new VideoFrame(data, init);
};

export const sharedFrame = (
	slot: number,
	timestamp: number,
	create: FrameFactory = createFrame,
): VideoFrame | null => {
	if (!buffer || !layout || slot < 0 || slot >= layout.slots) return null;

	const size = sharedFrameSize(layout);

	if ((slot + 1) * size > buffer.byteLength) return null;

	return create(new Uint8Array(buffer, slot * size, size), {
		format: "NV12",
		codedWidth: layout.width,
		codedHeight: layout.height,
		timestamp,
		colorSpace: COLOR_SPACE,
	});
};
