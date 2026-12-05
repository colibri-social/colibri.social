import { createEffect, createSignal, on, onCleanup } from "solid-js";

const IMAGE_RETRY_MS = [1_500, 5_000];

export const createImageRetry = (source: () => string | undefined) => {
	const [failed, setFailed] = createSignal(false);
	const [attempt, setAttempt] = createSignal(0);
	let retry: ReturnType<typeof setTimeout> | undefined;

	const stopRetry = () => {
		clearTimeout(retry);
		retry = undefined;
	};

	onCleanup(stopRetry);

	createEffect(
		on(
			source,
			() => {
				stopRetry();
				setFailed(false);
				setAttempt(0);
			},
			{ defer: true },
		),
	);

	const fail = () => {
		setFailed(true);

		const delay = IMAGE_RETRY_MS[attempt()];

		if (delay === undefined || retry) return;

		retry = setTimeout(() => {
			retry = undefined;
			setAttempt((count) => count + 1);
			setFailed(false);
		}, delay);
	};

	return { failed, attempt, fail };
};
