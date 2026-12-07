import type { LiveEvent } from "@colibri-social/sdk";
import type { RemoteLive } from "./source";

export const createFakeLive = () => {
	const listeners = new Set<(event: LiveEvent) => void>();
	const sent: unknown[] = [];
	const watched: Array<{ target: unknown; released: boolean }> = [];
	const assigned: Array<ReadonlyMap<string, string>> = [];

	const live: RemoteLive = {
		assign: (routes) => {
			assigned.push(routes);
		},
		subscribe: (listener) => {
			listeners.add(listener);

			return () => listeners.delete(listener);
		},
		send: (frame) => {
			sent.push(frame);

			return true;
		},
		watch: (target) => {
			const entry = { target, released: false };

			watched.push(entry);

			return () => {
				entry.released = true;
			};
		},
	};

	return {
		live,
		sent,
		watched,
		assigned,
		emit: (event: LiveEvent) => {
			for (const listener of listeners) listener(event);
		},
	};
};
