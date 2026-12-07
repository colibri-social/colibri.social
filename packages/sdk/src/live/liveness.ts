import { createLogger } from "@colibri-social/lib";

const log = createLogger("live");

export const HEARTBEAT_MS = 20_000;
export const PROBE_TIMEOUT_MS = 5_000;

export type LivenessOptions = {
	closed: () => boolean;
	active: () => boolean;
	isOpen: () => boolean;
	sendProbe: () => boolean;
	lastFrameAt: () => number;
	onBroken: () => void;
	onUnresponsive: () => void;
};

export const createLiveness = (options: LivenessOptions) => {
	let heartbeat: ReturnType<typeof setInterval> | null = null;
	let probeTimer: ReturnType<typeof setTimeout> | null = null;

	const clearProbe = () => {
		if (!probeTimer) return;

		clearTimeout(probeTimer);
		probeTimer = null;
	};

	const stop = () => {
		if (!heartbeat) return;

		clearInterval(heartbeat);
		heartbeat = null;
	};

	const probe = () => {
		if (!options.active()) return;

		if (!options.isOpen()) {
			options.onBroken();

			return;
		}

		if (probeTimer) return;

		const probedAt = Date.now();

		if (!options.sendProbe()) {
			options.onBroken();

			return;
		}

		probeTimer = setTimeout(() => {
			probeTimer = null;

			if (options.closed() || !options.isOpen()) return;
			if (options.lastFrameAt() >= probedAt) return;

			log.warn("no reply to the liveness probe, reconnecting");
			options.onUnresponsive();
		}, PROBE_TIMEOUT_MS);
	};

	return {
		probe,
		clearProbe,
		stop,
		start: (isCurrent: () => boolean) => {
			stop();

			heartbeat = setInterval(() => {
				if (isCurrent()) probe();
			}, HEARTBEAT_MS);
		},
	};
};
