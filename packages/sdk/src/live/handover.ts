import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { HostTracker } from "./hosts.js";
import type { DrainNotice, LiveSocket } from "./types.js";

const log = createLogger("live");

export const HANDOVER_TIMEOUT_MS = 10_000;

const FALLBACK_DRAIN_MS = 60_000;

export type HandoverSlotOptions = {
	hasWanted: () => boolean;
	isCurrent: (socket: LiveSocket) => boolean;
};

export const createHandoverSlot = (options: HandoverSlotOptions) => {
	let previous: LiveSocket | null = null;
	let timer: ReturnType<typeof setTimeout> | null = null;

	const retire = () => {
		const stale = previous;

		if (timer) clearTimeout(timer);

		timer = null;
		previous = null;
		stale?.close();
	};

	return {
		retire,
		holds: (socket: LiveSocket) => previous === socket,
		pending: () => previous !== null,
		hold: (socket: LiveSocket) => {
			retire();
			previous = socket;
		},
		forget: (socket: LiveSocket): boolean => {
			if (previous !== socket) return false;

			previous = null;

			return true;
		},
		await: (socket: LiveSocket) => {
			if (!previous) return;

			if (!options.hasWanted()) {
				retire();

				return;
			}

			timer = setTimeout(() => {
				timer = null;

				if (!options.isCurrent(socket)) return;

				log.warn("the new node didn't confirm the subscriptions in time");
				retire();
			}, HANDOVER_TIMEOUT_MS);
		},
	};
};

export type DrainHandlerOptions = {
	hosts: HostTracker;
	refreshHosts?: () => Promise<void>;
	currentHost: () => string;
	stillOn: (socket: LiveSocket, host: string) => boolean;
	handOver: (socket: LiveSocket, target: string) => void;
	announce: (notice: DrainNotice) => void;
};

export const createDrainHandler = (options: DrainHandlerOptions) => {
	const announce = (
		until: number,
		reason: string | undefined,
		host: string,
	) => {
		options.announce({ deadline: until, reason, host });

		log.info("the node is going offline and no other node is available", {
			reason,
		});
	};

	const moveTo = (
		socket: LiveSocket,
		target: string,
		reason: string | undefined,
	) => {
		log.info("moving the event socket to another node", { reason });
		options.handOver(socket, target);
	};

	return (socket: LiveSocket, deadline: string, reason: string | undefined) => {
		const at = Date.parse(deadline);
		const until = Number.isFinite(at) ? at : Date.now() + FALLBACK_DRAIN_MS;
		const current = options.currentHost();

		options.hosts.drainUntil(current, until);

		const alternative = options.hosts.alternative(current);

		if (alternative) {
			moveTo(socket, alternative, reason);
			options.hosts.refreshSoon();

			return;
		}

		if (!options.refreshHosts) {
			announce(until, reason, current);

			return;
		}

		void options
			.refreshHosts()
			.catch((err) => {
				log.warn("couldn't refresh the nodes for a drain", {
					code: classifyThrown(err).code,
				});
			})
			.then(() => {
				if (!options.stillOn(socket, current)) return;

				const refreshed = options.hosts.alternative(current);

				if (refreshed) {
					moveTo(socket, refreshed, reason);

					return;
				}

				announce(until, reason, current);
			});
	};
};
