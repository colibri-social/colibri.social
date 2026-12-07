import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { LiveEvent } from "../events.js";

const log = createLogger("live");

export const createEventHub = () => {
	const listeners = new Set<(event: LiveEvent) => void>();

	return {
		dispatch: (event: LiveEvent) => {
			for (const listener of listeners) {
				try {
					listener(event);
				} catch (err) {
					log.error("a live listener threw", {
						type: event.$type,
						code: classifyThrown(err).code,
					});
				}
			}
		},
		subscribe: (listener: (event: LiveEvent) => void) => {
			listeners.add(listener);

			return () => {
				listeners.delete(listener);
			};
		},
		clear: () => {
			listeners.clear();
		},
	};
};
