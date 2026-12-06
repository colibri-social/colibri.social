import { nextTid } from "@colibri-social/lib";
import { untrack } from "solid-js";
import { type ForwardInput, MESSAGE_COLLECTION } from "../source";
import type { MessageView, SpaceRef } from "../types";
import type { StoreCore } from "./core";
import type { Writes } from "./writes";

export const createMessageMoves = (core: StoreCore, writes: Writes) => {
	const { source, channels } = core;

	return {
		moveMessages: async (input: {
			source: SpaceRef;
			destination: SpaceRef;
			messages: readonly MessageView[];
		}) => {
			const rkeys = input.messages.map((message) => message.rkey);
			const from = channels.get(input.source);
			const to = channels.get(input.destination);
			const removed = from?.detach(rkeys) ?? [];
			const moving = removed.length > 0 ? removed : input.messages;

			to?.attach(moving);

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
				to?.detach(rkeys);
				from?.attach(moving);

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
