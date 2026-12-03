const HISTORY = 3;

export class SampleFifo {
	constructor(capacity) {
		this.buffer = new Float32Array(capacity);
		this.size = 0;
	}

	push(samples, count = samples.length) {
		const needed = this.size + count;

		if (needed > this.buffer.length) {
			const grown = new Float32Array(Math.max(needed, this.buffer.length * 2));

			grown.set(this.buffer.subarray(0, this.size));
			this.buffer = grown;
		}

		this.buffer.set(samples.subarray(0, count), this.size);
		this.size = needed;
	}

	take(target) {
		const count = target.length;

		target.set(this.buffer.subarray(0, count));
		this.buffer.copyWithin(0, count, this.size);
		this.size -= count;
	}
}

export class StreamResampler {
	constructor(inputRate, outputRate, maxInput) {
		this.step = inputRate / outputRate;
		this.work = new Float32Array(maxInput + HISTORY);

		this.output = new Float32Array(
			Math.ceil((maxInput + HISTORY) / this.step) + 2,
		);

		this.position = HISTORY;
	}

	process(input, fifo) {
		const work = this.work;
		const length = HISTORY + input.length;
		const output = this.output;

		work.set(input, HISTORY);

		let position = this.position;
		let count = 0;

		while (Math.floor(position) + 2 < length) {
			const index = Math.floor(position);
			const t = position - index;
			const x0 = work[index - 1];
			const x1 = work[index];
			const x2 = work[index + 1];
			const x3 = work[index + 2];
			const c1 = 0.5 * (x2 - x0);
			const c2 = x0 - 2.5 * x1 + 2 * x2 - 0.5 * x3;
			const c3 = 0.5 * (x3 - x0) + 1.5 * (x1 - x2);

			output[count] = ((c3 * t + c2) * t + c1) * t + x1;
			count += 1;
			position += this.step;
		}

		work.copyWithin(0, length - HISTORY, length);
		this.position = position - (length - HISTORY);
		fifo.push(output, count);
	}
}
