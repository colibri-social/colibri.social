import { nextTid, nextTidAfter } from "@colibri-social/lib";
import {
	byPlacement,
	MESSAGE_COLLECTION,
	type MessageView,
	placementOf,
	type SpaceRef,
} from "@colibri-social/sdk";
import { untrack } from "solid-js";
import { summarizeMessage } from "../channel-summary";
import type { createNotificationStore } from "../notifications";
import type { ForwardInput } from "../source";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import type { Summaries } from "./summaries";
import type { Writes } from "./writes";

export const createMessageMoves = (
	core: StoreCore,
	writes: Writes,
	summaries: Summaries,
	notifications: ReturnType<typeof createNotificationStore>,
) => {
	const { source, channels } = core;

	return {
		moveMessages: async (input: {
			source: SpaceRef;
			destination: SpaceRef;
			messages: readonly MessageView[];
		}) => {
			const rkeys = input.messages.map((message) => message.rkey);

			notifications.markMoved(input.source, rkeys);

			const from = channels.get(input.source);
			const to = channels.get(input.destination);
			const removed = from?.detach(rkeys) ?? [];
			const moving = removed.length > 0 ? removed : input.messages;
			const bottom = untrack(() => to?.messages())?.at(-1);
			const floor = bottom && placementOf(bottom);

			for (const rkey of rkeys) summaries.movedBack(input.destination, rkey);

			const placed = moving
				.filter((message) => message.channel !== input.destination)
				.sort(byPlacement)
				.map((message) => ({ ...message, placement: nextTidAfter(floor) }));

			to?.attach(placed);
			summaries.movedOut(input.source, rkeys);

			const newest = placed.at(-1);

			if (newest) {
				summaries.putSummary(summarizeMessage(newest, input.destination));
			}

			try {
				return await source.moveMessages({
					source: input.source,
					destination: input.destination,
					subjects: input.messages.map((message) => ({
						did: message.author.did,
						collection: MESSAGE_COLLECTION,
						rkey: message.rkey,
					})),
				});
			} catch (error) {
				notifications.unmarkMoved(input.source, rkeys);
				to?.detach(rkeys);
				from?.attach(moving);

				for (const rkey of rkeys) summaries.movedBack(input.source, rkey);

				void summaries.loadSummaries(
					communityOfRef(input.source),
					input.source,
				);

				void summaries.loadSummaries(
					communityOfRef(input.destination),
					input.destination,
				);

				throw error;
			}
		},
		peekMessage: (ref: SpaceRef, rkey: string): MessageView | undefined =>
			channels
				.get(ref)
				?.messages()
				.find((entry) => entry.rkey === rkey),
		forward: (input: ForwardInput): Promise<unknown> => {
			const message = untrack(() => channels.get(input.from)?.messages())?.find(
				(entry) => entry.rkey === input.rkey,
			);

			const issued = writes.outbox.enqueue({
				t: "forward",
				from: input.from,
				rkey: input.rkey,
				to: input.to,
				...(input.text !== undefined ? { text: input.text } : {}),
				...(input.facets?.length ? { facets: input.facets } : {}),
				forwardRkey: nextTid(),
				...(message ? { message } : {}),
			});

			return issued.settled;
		},
	};
};
