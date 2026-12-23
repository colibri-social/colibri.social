const SETTLE_MS = 1_000;
const IDLE_TIMEOUT_MS = 1_000;
const FALLBACK_IDLE_MS = 300;
const BUSY_POLL_MS = 150;
const MAX_WAIT_MS = 5_000;

export type IdleEnvironment = {
	busy: () => boolean;
	now: () => number;
	after: (ms: number, run: () => void) => () => void;
	idle: (run: () => void) => () => void;
};

const pointers = new Set<number>();
let paneMotion = false;

export const setPaneMotion = (moving: boolean) => {
	paneMotion = moving;
};

export const paneInMotion = () => {
	return paneMotion;
};

const interactionBusy = () => {
	return paneMotion || pointers.size > 0;
};

if (typeof window !== "undefined") {
	const release = (event: PointerEvent) => {
		pointers.delete(event.pointerId);
	};

	window.addEventListener(
		"pointerdown",
		(event) => pointers.add(event.pointerId),
		{ capture: true, passive: true },
	);

	window.addEventListener("pointerup", release, {
		capture: true,
		passive: true,
	});

	window.addEventListener("pointercancel", release, {
		capture: true,
		passive: true,
	});

	window.addEventListener("blur", () => pointers.clear());
}

const after = (ms: number, run: () => void) => {
	const timer = setTimeout(run, ms);

	return () => clearTimeout(timer);
};

const idle = (run: () => void) => {
	if (typeof window.requestIdleCallback !== "function") {
		return after(FALLBACK_IDLE_MS, run);
	}

	const handle = window.requestIdleCallback(run, {
		timeout: IDLE_TIMEOUT_MS,
	});

	return () => window.cancelIdleCallback(handle);
};

const browserIdleEnvironment = (): IdleEnvironment => {
	return {
		busy: interactionBusy,
		now: () => Date.now(),
		after,
		idle,
	};
};

export const whenInteractionIdle = (
	run: () => void,
	environment: IdleEnvironment = browserIdleEnvironment(),
): (() => void) => {
	const deadline = environment.now() + MAX_WAIT_MS;
	let cancel = () => {};

	const attempt = () => {
		if (environment.busy() && environment.now() < deadline) {
			cancel = environment.after(BUSY_POLL_MS, attempt);

			return;
		}

		cancel = environment.idle(run);
	};

	cancel = environment.after(SETTLE_MS, attempt);

	return () => cancel();
};
