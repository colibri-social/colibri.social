type Point = { x: number; y: number };
type Sample = { x: number; y: number; at: number };

export const createPointerTracker = () => {
	const pointers = new Map<number, Point>();
	let samples: Sample[] = [];

	const velocity = () => {
		if (samples.length < 2) return { x: 0, y: 0 };

		const first = samples[0] as Sample;
		const last = samples[samples.length - 1] as Sample;
		const elapsed = Math.max(1, last.at - first.at);

		return { x: (last.x - first.x) / elapsed, y: (last.y - first.y) / elapsed };
	};

	const track = (x: number, y: number) => {
		const at = performance.now();

		samples.push({ x, y, at });
		samples = samples.filter((sample) => at - sample.at < 100);
	};

	const resetSamples = () => {
		samples = [];
	};

	const pinchState = () => {
		const [a, b] = [...pointers.values()] as [Point, Point];

		return {
			distance: Math.hypot(a.x - b.x, a.y - b.y),
			midX: (a.x + b.x) / 2,
			midY: (a.y + b.y) / 2,
		};
	};

	return { pointers, velocity, track, resetSamples, pinchState };
};
