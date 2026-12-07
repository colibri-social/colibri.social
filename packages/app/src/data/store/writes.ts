import { classifyThrown } from "@colibri-social/lib";
import type { Did, SpaceRef } from "@colibri-social/sdk";
import { createArrivalOrder } from "../arrival-order";
import { createOutbox } from "../outbox/outbox";
import type { OutboxEvent } from "../outbox/types";
import type { LiveEvent } from "../source";
import type { StoreCore } from "./core";
import { channelOfOp } from "./helpers";
import type { WriteFailure } from "./types";

export const createWrites = (core: StoreCore) => {
	const { source, options } = core;
	const typingListeners = new Map<SpaceRef, (did: Did) => void>();
	const typingStops = new Map<SpaceRef, (did: Did) => void>();
	const sentNonces = new Map<string, string>();
	const arrivals = createArrivalOrder();

	const outbox = createOutbox({
		source,
		queue: options.outbox?.queue,
		held: options.outbox?.held,
	});

	const outboxListeners = new Map<SpaceRef, (event: OutboxEvent) => void>();

	outbox.subscribe((event) => {
		const ref = channelOfOp(event.entry.op);

		if (ref) outboxListeners.get(ref)?.(event);
	});

	const writeFailureListeners = new Set<(failure: WriteFailure) => void>();

	const notifyWriteFailure = (failure: WriteFailure) => {
		for (const listener of [...writeFailureListeners]) listener(failure);
	};

	const reportWriteFailure = (kind: WriteFailure["kind"], thrown: unknown) => {
		const code = classifyThrown(thrown, { method: `outbox.${kind}` }).code;

		notifyWriteFailure({ kind, code });
	};

	return {
		typingListeners,
		typingStops,
		sentNonces,
		arrivals,
		outbox,
		outboxListeners,
		messageListeners: new Map<SpaceRef, (event: LiveEvent) => boolean>(),
		notifyWriteFailure,
		reportWriteFailure,
		onWriteFailed: (listener: (failure: WriteFailure) => void) => {
			writeFailureListeners.add(listener);

			return () => writeFailureListeners.delete(listener);
		},
	};
};

export type Writes = ReturnType<typeof createWrites>;
