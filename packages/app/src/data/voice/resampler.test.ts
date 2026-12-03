import { SampleFifo, StreamResampler } from "@colibri-social/assets/resampler";
import { describe, expect, it } from "vitest";

const QUANTUM = 128;
const FRAME = 480;

const sine = (rate: number, frequency: number, length: number) => {
	return Float32Array.from({ length }, (_, i) => {
		return Math.sin((2 * Math.PI * frequency * i) / rate);
	});
};

const zeroCrossings = (samples: Float32Array) => {
	let count = 0;

	for (let i = 1; i < samples.length; i += 1) {
		if (samples[i - 1] < 0 !== samples[i] < 0) count += 1;
	}

	return count;
};

const roundTrip = (rate: number, input: Float32Array) => {
	const toModel = new StreamResampler(rate, 48000, QUANTUM);
	const fromModel = new StreamResampler(48000, rate, FRAME);
	const model = new SampleFifo(FRAME * 4);
	const device = new SampleFifo(FRAME * 4);
	const frame = new Float32Array(FRAME);
	const output: number[] = [];
	const block = new Float32Array(QUANTUM);
	let peak = 0;

	for (let start = 0; start + QUANTUM <= input.length; start += QUANTUM) {
		toModel.process(input.subarray(start, start + QUANTUM), model);

		while (model.size >= FRAME) {
			model.take(frame);
			fromModel.process(frame, device);
		}

		peak = Math.max(peak, device.size);

		if (device.size >= QUANTUM) {
			device.take(block);
			output.push(...block);
		}
	}

	return { output: Float32Array.from(output), peak, pending: device.size };
};

describe("StreamResampler", () => {
	it("passes 48 kHz through unchanged", () => {
		const input = sine(48000, 1000, QUANTUM * 4);
		const resampler = new StreamResampler(48000, 48000, QUANTUM);
		const fifo = new SampleFifo(QUANTUM * 8);

		for (let start = 0; start < input.length; start += QUANTUM) {
			resampler.process(input.subarray(start, start + QUANTUM), fifo);
		}

		const result = new Float32Array(fifo.size);

		fifo.take(result);

		expect(Array.from(result.subarray(0, 100))).toEqual(
			Array.from(input.subarray(0, 100)),
		);
	});

	it("converts 44.1 kHz to 48 kHz at the right length and pitch", () => {
		const input = sine(44100, 1000, 44100);
		const resampler = new StreamResampler(44100, 48000, QUANTUM);
		const fifo = new SampleFifo(QUANTUM * 4);

		for (let start = 0; start + QUANTUM <= input.length; start += QUANTUM) {
			resampler.process(input.subarray(start, start + QUANTUM), fifo);
		}

		const result = new Float32Array(fifo.size);

		fifo.take(result);

		const seconds = result.length / 48000;

		expect(
			Math.abs(seconds - (Math.floor(44100 / QUANTUM) * QUANTUM) / 44100),
		).toBeLessThan(0.001);

		expect(zeroCrossings(result) / seconds).toBeCloseTo(2000, -1);
	});

	it.each([
		44100, 32000, 16000,
	])("round-trips %i Hz through 48 kHz without drift", (rate) => {
		const input = sine(rate, 440, rate * 10);
		const { output, peak, pending } = roundTrip(rate, input);
		const consumed = output.length + pending;

		expect(Math.abs(consumed - input.length)).toBeLessThan(FRAME * 2);
		expect(peak).toBeLessThan(FRAME * 3);
		expect(zeroCrossings(output) / (output.length / rate)).toBeCloseTo(880, -1);
	});
});
