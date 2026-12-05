export const AUDIO_SAMPLE_RATE = 48_000;
const AUDIO_PROCESSOR = "colibri-capture-audio";

const MAX_QUEUED_FRAMES = AUDIO_SAMPLE_RATE / 10;

export const WORKLET_SOURCE = `
class ColibriCaptureAudio extends AudioWorkletProcessor {
	constructor() {
		super();
		this.queue = [];
		this.offset = 0;
		this.queued = 0;
		this.hold = 0;
		this.pad = 0;
		this.port.onmessage = (event) => {
			if (typeof event.data.hold === "number") {
				this.retarget(Math.max(0, Math.round(event.data.hold)));
				return;
			}
			this.queue.push(event.data);
			this.queued += event.data.frames;
			this.trim();
		};
	}

	retarget(hold) {
		const change = hold - this.hold;
		this.hold = hold;
		if (change > 0) {
			this.pad += change;
			return;
		}
		this.skip(-change);
	}

	skip(frames) {
		let remaining = frames;
		const padded = Math.min(this.pad, remaining);
		this.pad -= padded;
		remaining -= padded;
		while (remaining > 0 && this.queue.length > 0) {
			const chunk = this.queue[0];
			const available = chunk.frames - this.offset;
			if (available > remaining) {
				this.offset += remaining;
				return;
			}
			remaining -= available;
			this.queued -= this.queue.shift().frames;
			this.offset = 0;
		}
	}

	trim() {
		const cap = this.hold + ${MAX_QUEUED_FRAMES};
		while (this.queue.length > 1 && this.queued - this.offset + this.pad > cap) {
			if (this.pad > 0) {
				this.pad = Math.max(0, this.pad - this.queue[0].frames);
				continue;
			}
			this.queued -= this.queue.shift().frames;
			this.offset = 0;
		}
	}

	process(_inputs, outputs) {
		const output = outputs[0];
		if (!output || output.length === 0) return true;

		const needed = output[0].length;
		let written = Math.min(this.pad, needed);

		for (let channel = 0; channel < output.length; channel += 1) {
			output[channel].fill(0, 0, written);
		}
		this.pad -= written;

		while (written < needed && this.queue.length > 0) {
			const chunk = this.queue[0];
			const available = chunk.frames - this.offset;
			const take = Math.min(available, needed - written);

			for (let channel = 0; channel < output.length; channel += 1) {
				const plane = chunk.planes[Math.min(channel, chunk.planes.length - 1)];
				output[channel].set(
					plane.subarray(this.offset, this.offset + take),
					written,
				);
			}

			this.offset += take;
			written += take;

			if (this.offset >= chunk.frames) {
				this.queued -= this.queue.shift().frames;
				this.offset = 0;
			}
		}

		for (let channel = 0; channel < output.length; channel += 1) {
			output[channel].fill(0, written);
		}

		return true;
	}
}

registerProcessor(${JSON.stringify(AUDIO_PROCESSOR)}, ColibriCaptureAudio);
`;

interface NativeAudioChunk {
	frames: number;
	planes: Float32Array[];
}

export interface NativeAudioBridge {
	track: MediaStreamTrack;
	push: (chunk: NativeAudioChunk) => void;
	hold: (holdMs: number) => void;
	stop: () => void;
}

export const createNativeAudioBridge = async (): Promise<NativeAudioBridge> => {
	const context = new AudioContext({ sampleRate: AUDIO_SAMPLE_RATE });
	const blob = new Blob([WORKLET_SOURCE], { type: "text/javascript" });
	const url = URL.createObjectURL(blob);

	try {
		await context.audioWorklet.addModule(url);
	} finally {
		URL.revokeObjectURL(url);
	}

	const node = new AudioWorkletNode(context, AUDIO_PROCESSOR, {
		numberOfInputs: 0,
		numberOfOutputs: 1,
		outputChannelCount: [2],
	});

	const destination = context.createMediaStreamDestination();

	node.connect(destination);

	if (context.state === "suspended") await context.resume();

	const track = destination.stream.getAudioTracks()[0];

	if (!track) {
		await context.close();

		throw new Error("the audio bridge produced no track");
	}

	return {
		track,
		push: (chunk) => {
			const buffer = chunk.planes[0]?.buffer;

			if (!buffer) return;

			node.port.postMessage(chunk, [buffer]);
		},
		hold: (holdMs) => {
			node.port.postMessage({
				hold: Math.round((holdMs * AUDIO_SAMPLE_RATE) / 1000),
			});
		},
		stop: () => {
			node.disconnect();
			track.stop();
			void context.close().catch(() => {});
		},
	};
};
