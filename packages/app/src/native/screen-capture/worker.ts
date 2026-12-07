export const WIRE_PARSER_SOURCE = `
function parseMessage(buffer) {
	const view = new DataView(buffer);
	const kind = view.getUint8(0);

	if (kind === 4) {
		return {
			kind: "shared",
			slot: view.getUint8(1),
			timestamp: Number(view.getBigInt64(2, false)),
			captured: Number(view.getBigInt64(10, false)),
			sent: Number(view.getBigInt64(18, false)),
		};
	}

	if (kind === 1 || kind === 3) {
		const timed = kind === 3;
		const channels = view.getUint8(1);
		const frames = view.getUint32(2, false);
		const header = timed ? 22 : 6;
		const samples = new Float32Array(buffer.slice(header));
		const planes = [];
		for (let channel = 0; channel < channels; channel += 1) {
			planes.push(samples.subarray(channel * frames, (channel + 1) * frames));
		}
		return {
			kind: "audio",
			frames,
			planes,
			buffer: samples.buffer,
			captured: timed ? Number(view.getBigInt64(6, false)) : null,
			sent: timed ? Number(view.getBigInt64(14, false)) : null,
		};
	}

	const timed = kind === 2;

	return {
		kind: "video",
		type: (view.getUint8(1) & 1) === 1 ? "key" : "delta",
		timestamp: Number(view.getBigInt64(2, false)),
		captured: timed ? Number(view.getBigInt64(10, false)) : null,
		sent: timed ? Number(view.getBigInt64(18, false)) : null,
		data: new Uint8Array(buffer, timed ? 26 : 10),
	};
}

function createCaptureClock() {
	let offset = Infinity;
	return {
		toLocal(captured, sent) {
			if (captured === null || sent === null) return null;
			const now = performance.timeOrigin + performance.now();
			offset = Math.min(offset, now - sent / 1000);
			return captured / 1000 + offset;
		},
	};
}

function createCaptureTimes() {
	const pending = new Map();
	return {
		remember(timestamp, captured) {
			if (captured === null) return;
			pending.set(timestamp, captured);
			if (pending.size > 64) pending.delete(pending.keys().next().value);
		},
		take(timestamp) {
			const captured = pending.get(timestamp);
			for (const key of pending.keys()) {
				if (key > timestamp) break;
				pending.delete(key);
			}
			return captured ?? null;
		},
	};
}

function decoderConfig(config) {
	const settings = {
		codec: config.codec,
		codedWidth: config.codedWidth,
		codedHeight: config.codedHeight,
		optimizeForLatency: true,
	};
	if (config.description) {
		settings.description = decodeBase64(config.description);
	}
	return settings;
}

function decodeBase64(value) {
	const binary = atob(value);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
	return bytes;
}
`;

const WORKER_SHELL = `
let activeSocket = null;

self.onmessage = (event) => {
	if (event.data && event.data.type === "stop") {
		try { activeSocket?.close(); } catch {}
		return;
	}

	const { url, token, mode } = event.data;
	let decoder = null;
	let writer = null;
	let closed = false;
	const clock = createCaptureClock();
	const times = createCaptureTimes();

	const fail = (stage, message) => {
		if (closed) return;
		closed = true;
		try { decoder?.close(); } catch {}
		try { writer?.close(); } catch {}
		try { activeSocket?.close(); } catch {}
		self.postMessage({ type: "error", stage, message: String(message) });
	};

	const finish = () => {
		if (closed) return;
		closed = true;
		try { decoder?.close(); } catch {}
		try { writer?.close(); } catch {}
		self.postMessage({ type: "ended" });
	};

	const emit = (frame) => {
		const captured = times.take(frame.timestamp);
		if (mode === "audio") {
			frame.close();
			return;
		}
		if (mode === "main") {
			self.postMessage({ type: "frame", frame, captured }, [frame]);
			return;
		}
		if (captured !== null) {
			self.postMessage({
				type: "videoLag",
				lag: performance.timeOrigin + performance.now() - captured,
			});
		}
		writer.write(frame).catch(() => {}).finally(() => frame.close());
	};

	if (mode === "main" || mode === "audio") {
		self.postMessage({ type: "ready" });
	} else {
		let generator;
		try {
			generator = new VideoTrackGenerator();
		} catch (error) {
			fail("bridge", error);
			return;
		}

		writer = generator.writable.getWriter();
		self.postMessage({ type: "track", track: generator.track }, [generator.track]);
	}

	const socket = new WebSocket(url + "?token=" + encodeURIComponent(token));
	socket.binaryType = "arraybuffer";
	activeSocket = socket;

	socket.onerror = () => fail("connection", "the capture connection failed");
	socket.onclose = () => finish();

	socket.onmessage = (message) => {
		if (typeof message.data === "string") {
			const config = JSON.parse(message.data);
			if (config.type !== "config") return;
			try { decoder?.close(); } catch {}
			decoder = new VideoDecoder({
				output: (frame) => emit(frame),
				error: (error) => fail("decode", error),
			});
			decoder.configure(decoderConfig(config));
			return;
		}

		const parsed = parseMessage(message.data);

		if (parsed.kind === "audio") {
			self.postMessage(
				{
					type: "audio",
					frames: parsed.frames,
					planes: parsed.planes,
					captured: clock.toLocal(parsed.captured, parsed.sent),
				},
				[parsed.buffer],
			);
			return;
		}

		if (parsed.kind === "shared") {
			self.postMessage({
				type: "sharedFrame",
				slot: parsed.slot,
				timestamp: parsed.timestamp,
				captured: clock.toLocal(parsed.captured, parsed.sent),
			});
			return;
		}

		if (!decoder || decoder.state !== "configured") return;
		times.remember(parsed.timestamp, clock.toLocal(parsed.captured, parsed.sent));
		try {
			decoder.decode(new EncodedVideoChunk({
				type: parsed.type,
				timestamp: parsed.timestamp,
				data: parsed.data,
			}));
		} catch (error) {
			fail("decode", error);
		}
	};
};
`;

export const workerSource = (): string => {
	return `${WIRE_PARSER_SOURCE}\n${WORKER_SHELL}`;
};
