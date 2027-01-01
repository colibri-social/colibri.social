export const createLoopTimer = (onEnd: () => void) => {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let startedAt = 0;
	let elapsed = 0;
	let currentRound: readonly unknown[] = [];

	const hold = () => {
		if (timer === undefined) return;

		clearTimeout(timer);
		timer = undefined;
		elapsed += performance.now() - startedAt;
	};

	const enterRound = (round: readonly unknown[]) => {
		const same =
			round.length === currentRound.length &&
			round.every((value, index) => value === currentRound[index]);

		if (same) return;

		hold();
		currentRound = round;
		elapsed = 0;
	};

	const run = (durationMs: number) => {
		hold();
		startedAt = performance.now();

		timer = setTimeout(
			() => {
				timer = undefined;
				elapsed = 0;
				onEnd();
			},
			Math.max(0, durationMs - elapsed),
		);
	};

	return { enterRound, run, hold };
};
