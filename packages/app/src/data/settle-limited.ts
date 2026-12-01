export const settleLimited = async <T, R>(
	items: readonly T[],
	limit: number,
	task: (item: T) => Promise<R>,
) => {
	const results: PromiseSettledResult<R>[] = new Array(items.length);
	let next = 0;

	const worker = async () => {
		while (next < items.length) {
			const index = next;

			next += 1;

			try {
				results[index] = {
					status: "fulfilled",
					value: await task(items[index] as T),
				};
			} catch (reason) {
				results[index] = { status: "rejected", reason };
			}
		}
	};

	const workers = Math.min(Math.max(1, limit), items.length);

	await Promise.all(Array.from({ length: workers }, worker));

	return results;
};
