import { createSignal, getOwner, onCleanup } from "solid-js";

const [now, setNow] = createSignal(Date.now());

let subscribers = 0;
let timer: ReturnType<typeof setInterval> | undefined;

export const useNow = () => {
	if (!getOwner()) return now;

	subscribers++;

	if (!timer) {
		setNow(Date.now());
		timer = setInterval(() => setNow(Date.now()), 1000);
	}

	onCleanup(() => {
		subscribers--;

		if (subscribers === 0 && timer) {
			clearInterval(timer);
			timer = undefined;
		}
	});

	return now;
};

const [today, setToday] = createSignal(new Date());

let todaySubscribers = 0;
let midnightTimer: ReturnType<typeof setTimeout> | undefined;

const nextMidnightIn = (from: Date) => {
	const midnight = new Date(
		from.getFullYear(),
		from.getMonth(),
		from.getDate() + 1,
	);

	return midnight.getTime() - from.getTime();
};

const refreshToday = () => {
	const current = new Date();

	if (current.toDateString() !== today().toDateString()) setToday(current);

	clearTimeout(midnightTimer);
	midnightTimer = setTimeout(refreshToday, nextMidnightIn(current) + 1000);
};

const onVisible = () => {
	if (document.visibilityState === "visible") refreshToday();
};

export const useToday = () => {
	if (!getOwner()) return today;

	todaySubscribers++;

	if (todaySubscribers === 1) {
		refreshToday();
		document.addEventListener("visibilitychange", onVisible);
	}

	onCleanup(() => {
		todaySubscribers--;

		if (todaySubscribers === 0) {
			clearTimeout(midnightTimer);
			midnightTimer = undefined;
			document.removeEventListener("visibilitychange", onVisible);
		}
	});

	return today;
};
