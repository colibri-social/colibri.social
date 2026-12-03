export declare class SampleFifo {
	constructor(capacity: number);
	buffer: Float32Array;
	size: number;
	push(samples: Float32Array, count?: number): void;
	take(target: Float32Array): void;
}

export declare class StreamResampler {
	constructor(inputRate: number, outputRate: number, maxInput: number);
	process(input: Float32Array, fifo: SampleFifo): void;
}
