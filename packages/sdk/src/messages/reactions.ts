import {
	buildReactionRecord,
	ColibriError,
	createLogger,
	nextTid,
	sameSpaceRecordRef,
} from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type { Records } from "../records/records.js";
import type { MessageIndex } from "./message-index.js";
import type { ReactInput } from "./types.js";

const log = createLogger("messages/reactions");

const REACTION_COLLECTION = "social.colibri.beta.reaction";

const recordRefOf = (
	value: unknown,
): { did: string; rkey: string } | undefined => {
	const ref = value as { did?: unknown; rkey?: unknown } | undefined;

	return typeof ref?.did === "string" && typeof ref.rkey === "string"
		? { did: ref.did, rkey: ref.rkey }
		: undefined;
};

export const createReactions = (deps: {
	records: Records;
	index: MessageIndex;
}) => {
	const { records, index } = deps;
	const reactionKeys = new Map<string, string>();

	const react = async (input: ReactInput): Promise<void> => {
		const known = index.find(input.channel, input.rkey);
		const author = known?.author.did ?? input.author;

		if (!author) {
			throw new ColibriError({
				code: "MessageNotFound",
				method: "message.react",
			});
		}

		const space = known?.channel ?? input.channel;
		const target = { did: author, rkey: input.rkey };
		const cacheKey = `${space}\n${input.rkey}\n${input.emoji}`;

		if (input.add) {
			const rkey = input.reaction ?? nextTid();

			const { $type: _type, ...record } = buildReactionRecord(
				input.emoji,
				target as never,
				space,
			);

			await records.space.create(
				{ space, collection: REACTION_COLLECTION, rkey },
				{
					...record,
					...(input.customEmoji ? { customEmoji: input.customEmoji } : {}),
				},
			);

			reactionKeys.set(cacheKey, rkey);

			return;
		}

		let rkey = reactionKeys.get(cacheKey) ?? input.reaction;

		if (!rkey) {
			const found = await records.space.find(
				{ space, collection: REACTION_COLLECTION },
				(value) => {
					if (value.emoji !== input.emoji) return false;

					const ref = sameSpaceRecordRef(
						space,
						MESSAGE_COLLECTION,
						typeof value.uri === "string" ? value.uri : undefined,
						recordRefOf(value.target),
					);

					return ref?.did === target.did && ref.rkey === target.rkey;
				},
			);

			rkey = found?.rkey;
		}

		if (!rkey) {
			log.warn("reaction record missing", { method: "reaction.delete" });

			return;
		}

		await records.space.delete({
			space,
			collection: REACTION_COLLECTION,
			rkey,
		});

		reactionKeys.delete(cacheKey);
	};

	return { react };
};
