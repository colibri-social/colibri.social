import type { SpaceRef } from "@colibri-social/sdk";
import { Outbox, type OutboxOptions } from "@colibri-social/sdk/outbox";
import { createSignal } from "solid-js";

const browserWake = (nudge: () => void) => {
	if (typeof window === "undefined") return () => {};

	const onVisible = () => {
		if (document.visibilityState === "visible") nudge();
	};

	window.addEventListener("online", nudge);
	document.addEventListener("visibilitychange", onVisible);

	return () => {
		window.removeEventListener("online", nudge);
		document.removeEventListener("visibilitychange", onVisible);
	};
};

export const createOutbox = (options: Omit<OutboxOptions, "wake">) => {
	const outbox = new Outbox({ ...options, wake: browserWake });
	const [entries, setEntries] = createSignal(outbox.entries());
	const [version, setVersion] = createSignal(0);

	const stop = outbox.onChange((next) => {
		setEntries(next);
		setVersion((value) => value + 1);
	});

	return {
		...outbox,
		entries,
		pendingCount: () => entries().filter((entry) => !entry.failed).length,
		isRateLimited: (channel: SpaceRef) => {
			version();

			return outbox.isRateLimited(channel);
		},
		dispose: () => {
			stop();
			outbox.dispose();
		},
	};
};
