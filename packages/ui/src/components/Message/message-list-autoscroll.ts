import { onCleanup } from "solid-js";
import { SCROLL_START_MS } from "./message-list-constants";

type Done = (interrupted: boolean) => void;

export const createAutoScroll = (
	onFinish: (interrupted: boolean, done: Done | undefined) => void,
) => {
	let active = false;
	let done: Done | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const finish = (interrupted = false) => {
		if (!active) return;

		active = false;
		clearTimeout(timer);

		const callback = done;

		done = undefined;
		onFinish(interrupted, callback);
	};

	const arm = (delay: number) => {
		clearTimeout(timer);
		timer = setTimeout(() => finish(), delay);
	};

	const start = (callback?: Done) => {
		if (active) finish(true);

		active = true;
		done = callback;
		arm(SCROLL_START_MS);
	};

	onCleanup(() => clearTimeout(timer));

	return {
		active: () => active,
		finish,
		arm,
		start,
	};
};
