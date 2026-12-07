import type { LiveStatus } from "./types.js";

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
export const UNREACHABLE_AFTER = 4;

export type ReconnectorOptions = {
	random: () => number;
	canRetry: () => boolean;
	connect: () => void;
	setStatus: (status: LiveStatus) => void;
	setRetryAt: (at: number | undefined) => void;
};

export const createReconnector = (options: ReconnectorOptions) => {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let hadConnectedOnce = false;
	let attempt = 0;
	let failures = 0;

	const backoffMs = (n: number): number => {
		const capped = Math.min(RECONNECT_BASE_MS * 2 ** n, RECONNECT_MAX_MS);

		return capped * (0.8 + options.random() * 0.4);
	};

	return {
		everConnected: () => hadConnectedOnce,
		opened: () => {
			hadConnectedOnce = true;
			attempt = 0;
			failures = 0;
		},
		restart: () => {
			attempt = 0;
		},
		fail: () => {
			failures++;

			if (hadConnectedOnce) {
				options.setStatus("reconnecting");
			} else {
				options.setStatus(
					failures >= UNREACHABLE_AFTER ? "unreachable" : "connecting",
				);
			}

			if (!options.canRetry()) return;

			const delay = backoffMs(attempt++);

			options.setRetryAt(Date.now() + delay);
			timer = setTimeout(options.connect, delay);
		},
		clear: () => {
			options.setRetryAt(undefined);

			if (!timer) return;

			clearTimeout(timer);
			timer = null;
		},
	};
};
