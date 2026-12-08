import { classifyThrown } from "@colibri-social/lib";
import type { Did, LiveEvent, SpaceRef } from "@colibri-social/sdk";
import {
	type OutboxEvent,
	RateBudget,
	reactionId,
} from "@colibri-social/sdk/outbox";
import { createArrivalOrder } from "../arrival-order";
import { createOutbox } from "../outbox/outbox";
import type { StoreCore } from "./core";
import { channelOfOp } from "./helpers";
import type { WriteFailure } from "./types";

export const createWrites = (core: StoreCore) => {
	const { source, options } = core;
	const typingListeners = new Map<SpaceRef, (did: Did) => void>();
	const typingStops = new Map<SpaceRef, (did: Did) => void>();
	const sentNonces = new Map<string, string>();
	const arrivals = createArrivalOrder();

	const budget = new RateBudget({ limits: () => options.live?.rateLimits?.() });

	const outbox = createOutbox({
		target: source,
		queue: options.outbox?.queue,
		held: options.outbox?.held,
		budget,
	});

	const messageListeners = new Map<SpaceRef, (event: LiveEvent) => boolean>();

	source.subscribe((event) => {
		const viewer = core.viewer.did;

		if (event.$type === "rateLimitedEvent") {
			messageListeners.get(event.channel)?.(event);

			return;
		}

		if (
			event.$type === "messageEvent" &&
			event.event === "create" &&
			event.message?.author.did === viewer
		) {
			budget.note(
				"messages",
				event.channel,
				event.message.rkey,
				event.message.rkey,
			);
		}

		if (
			event.$type === "reactionEvent" &&
			event.event === "create" &&
			event.actor === viewer
		) {
			budget.note(
				"reactions",
				event.channel,
				reactionId(event.target.rkey, event.emoji),
			);
		}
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
		messageListeners,
		notifyWriteFailure,
		reportWriteFailure,
		onWriteFailed: (listener: (failure: WriteFailure) => void) => {
			writeFailureListeners.add(listener);

			return () => writeFailureListeners.delete(listener);
		},
	};
};

export type Writes = ReturnType<typeof createWrites>;
