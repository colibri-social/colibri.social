import {
	buildMessageRecord,
	buildReactionRecord,
	ColibriError,
	nextTid,
	sameSpaceRecordRef,
} from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type { Facet } from "../types.js";
import type { ClientContext } from "./context.js";

export type MessageInput = string | { text: string; facets?: Facet[] };

export type RecordRef = { did: string; rkey: string };

const REACTION_COLLECTION = "social.colibri.beta.reaction";

type RecordValue = Record<string, unknown>;

const textOf = (input: MessageInput) => {
	return typeof input === "string" ? { text: input } : input;
};

const refOf = (value: unknown): RecordRef | undefined => {
	const ref = value as { did?: unknown; rkey?: unknown } | undefined;

	return typeof ref?.did === "string" && typeof ref.rkey === "string"
		? { did: ref.did, rkey: ref.rkey }
		: undefined;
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

export const createMessage = async (
	context: ClientContext,
	channel: string,
	input: MessageInput,
	parent?: RecordRef,
): Promise<string> => {
	const { text, facets } = textOf(input);
	const rkey = nextTid();

	const record = buildMessageRecord({
		text,
		facets: facets as never,
		createdAt: new Date().toISOString(),
		parent: parent as never,
		space: channel,
	});

	await context.records.space.create(
		{ space: channel, collection: MESSAGE_COLLECTION, rkey },
		record as unknown as RecordValue,
	);

	return rkey;
};

export const editMessage = async (
	context: ClientContext,
	channel: string,
	rkey: string,
	input: MessageInput,
): Promise<void> => {
	const { text, facets } = textOf(input);
	const target = { space: channel, collection: MESSAGE_COLLECTION, rkey };
	const stored = await context.records.space.get(target);
	const { facets: _facets, ...kept } = (stored.value ?? {}) as RecordValue;

	await context.records.space.put(target, {
		...kept,
		text,
		...(facets?.length ? { facets } : {}),
		updatedAt: new Date().toISOString(),
	});
};

export const deleteMessage = (
	context: ClientContext,
	channel: string,
	rkey: string,
): Promise<void> => {
	return context.records.space.delete({
		space: channel,
		collection: MESSAGE_COLLECTION,
		rkey,
	});
};

export const addReaction = async (
	context: ClientContext,
	channel: string,
	target: RecordRef,
	emoji: string,
): Promise<void> => {
	const { $type: _type, ...record } = buildReactionRecord(
		emoji,
		target as never,
		channel,
	);

	await context.records.space.create(
		{ space: channel, collection: REACTION_COLLECTION, rkey: nextTid() },
		record as unknown as RecordValue,
	);
};

export const removeReaction = async (
	context: ClientContext,
	channel: string,
	target: RecordRef,
	emoji: string,
): Promise<boolean> => {
	const found = await context.records.space.find(
		{ space: channel, collection: REACTION_COLLECTION },
		(value) => {
			if (value.emoji !== emoji) return false;

			const ref = sameSpaceRecordRef(
				channel,
				MESSAGE_COLLECTION,
				typeof value.uri === "string" ? value.uri : undefined,
				refOf(value.target),
			);

			return ref?.did === target.did && ref.rkey === target.rkey;
		},
	);

	if (!found) return false;

	await context.records.space.delete({
		space: channel,
		collection: REACTION_COLLECTION,
		rkey: found.rkey,
	});

	return true;
};
