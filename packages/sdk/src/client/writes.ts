import { ColibriError, nextTid } from "@colibri-social/lib";
import type { OutboxOp, OutboxResult } from "../outbox/types.js";
import type { Did, Facet, SpaceRef } from "../types.js";
import type { ClientContext } from "./context.js";

/**
 * Message text, or text with facets, files and suppressed link previews.
 */
export type MessageInput =
	| string
	| {
			text: string;
			facets?: Facet[];
			/**
			 * Files to attach. They are uploaded before the message is sent.
			 */
			files?: File[];
			/**
			 * Links whose previews stay hidden. Each entry has to match the `uri` of
			 * a link facet in the message.
			 */
			suppressedEmbeds?: string[];
	  };

export type RecordRef = { did: string; rkey: string };

const contentOf = (input: MessageInput) => {
	return typeof input === "string" ? { text: input } : input;
};

export const requireOwn = (
	context: ClientContext,
	author: string,
	method: string,
) => {
	if (author === context.did) return;

	throw new ColibriError({
		code: "Forbidden",
		method,
		message: "only the author can change this record",
	});
};

export const write = async (
	context: ClientContext,
	op: OutboxOp,
): Promise<OutboxResult> => {
	const ticket = context.outbox.enqueue(op);

	try {
		return await ticket.settled;
	} catch (error) {
		context.outbox.discard(ticket.seq);

		throw error;
	}
};

export const sendMessage = async (
	context: ClientContext,
	channel: SpaceRef,
	input: MessageInput,
	parent?: RecordRef,
): Promise<string> => {
	const { text, facets, files, suppressedEmbeds } = contentOf(input);
	const rkey = nextTid();

	await write(context, {
		t: "send",
		channel,
		rkey,
		text,
		...(facets?.length ? { facets } : {}),
		...(parent ? { parent: parent.rkey, parentAuthor: parent.did as Did } : {}),
		files: (files ?? []).map((file) => ({ file })),
		...(suppressedEmbeds?.length ? { suppressedEmbeds } : {}),
	});

	return rkey;
};

export const editMessage = async (
	context: ClientContext,
	channel: SpaceRef,
	rkey: string,
	input: MessageInput,
): Promise<void> => {
	const { text, facets, suppressedEmbeds } = contentOf(input);

	await write(context, {
		t: "edit",
		channel,
		rkey,
		text,
		...(facets?.length ? { facets } : {}),
		...(suppressedEmbeds ? { suppressedEmbeds } : {}),
	});
};
