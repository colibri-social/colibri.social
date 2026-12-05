import { createSignal, onCleanup } from "solid-js";
import { ANNOUNCE_INTERVAL_MS } from "./message-list-constants";
import { describeArrivals } from "./message-list-model";

export const createArrivalAnnouncer = () => {
	const [announcement, setAnnouncement] = createSignal("");
	let queue: (string | undefined)[] = [];
	let timer: ReturnType<typeof setTimeout> | undefined;
	let cooling = false;

	const flush = () => {
		timer = undefined;

		if (queue.length === 0) {
			cooling = false;

			return;
		}

		const text = describeArrivals(queue);

		queue = [];
		setAnnouncement("");
		requestAnimationFrame(() => setAnnouncement(text));
		cooling = true;
		timer = setTimeout(flush, ANNOUNCE_INTERVAL_MS);
	};

	const announce = (authors: readonly (string | undefined)[]) => {
		if (authors.length === 0) return;

		queue.push(...authors);

		if (!cooling) flush();
	};

	const clear = () => {
		queue = [];
	};

	onCleanup(() => clearTimeout(timer));

	return { announcement, announce, clear };
};
