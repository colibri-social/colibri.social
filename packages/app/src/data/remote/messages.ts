import {
	buildMessageRecord,
	buildReactionRecord,
	ColibriError,
	createLogger,
	nextTid,
	sameSpaceRecordRef,
} from "@colibri-social/lib";
import {
	type Datetime,
	EMBEDS_SUPPRESSED_LABEL,
	type Facet,
	type MessageView,
	type ProfileView,
	type SpaceRef,
} from "@colibri-social/sdk";
import type { Transport } from "@colibri-social/sdk/transport";
import type {
	EmbedSuppressionInput,
	ReactInput,
	SendMessageInput,
} from "../source";
import { MESSAGE_COLLECTION } from "../source";
import { createMessageForward } from "./message-forward";
import type { MessageIndex } from "./message-index";
import { createMessageLabels } from "./message-labels";
import { createMarkRead } from "./message-read";
import { type MessageViewInput, messageViewOf } from "./message-view";
import type { Records } from "./records";
import { createBlobUpload, type Uploads } from "./uploads";

const log = createLogger("remote/messages");

const recordRefOf = (
	value: unknown,
): { did: string; rkey: string } | undefined => {
	const ref = value as { did?: unknown; rkey?: unknown } | undefined;

	return typeof ref?.did === "string" && typeof ref.rkey === "string"
		? { did: ref.did, rkey: ref.rkey }
		: undefined;
};

const REACTION_COLLECTION = "social.colibri.beta.reaction";
const HIDDEN_LABEL = "hidden";

const messageNotFound = (method: string) => {
	return new ColibriError({ code: "MessageNotFound", method });
};

export const createMessageWrites = (deps: {
	transport: Transport;
	records: Records;
	index: MessageIndex;
	uploads: Uploads;
	viewer: () => ProfileView;
	uploadLimit: () => number;
}) => {
	const { transport, records, index, uploads } = deps;
	const uploadBlob = createBlobUpload(deps);
	const reactionKeys = new Map<string, string>();

	const require = (channel: string, rkey: string, method: string) => {
		const message = index.find(channel, rkey);

		if (!message) throw messageNotFound(method);

		return message;
	};

	const patch = (message: MessageView, next: Partial<MessageView>) => {
		const merged = { ...message, ...next } as MessageView;

		index.put(merged);

		return merged;
	};

	const { label, unlabel } = createMessageLabels(transport);

	const viewOf = (input: MessageViewInput) => {
		return messageViewOf(deps.viewer(), input);
	};

	const readOwn = async (channel: SpaceRef, rkey: string) => {
		const stored = await records.getInSpace({
			space: channel,
			collection: MESSAGE_COLLECTION,
			rkey,
		});

		return (stored.value ?? {}) as Record<string, unknown>;
	};

	return {
		uploadBlob,

		sendMessage: async (input: SendMessageInput) => {
			const rkey = input.rkey ?? nextTid();
			const createdAt = new Date().toISOString();

			const parent = input.parent
				? index.get(input.channel, input.parent)
				: undefined;

			const parentAuthor = parent?.author.did ?? input.parentAuthor;

			if (input.parent && !parentAuthor) {
				throw messageNotFound("message.parent");
			}

			const attached = uploads.resolve(input.attachments);

			const record = buildMessageRecord({
				text: input.text,
				facets: input.facets as never,
				createdAt,
				parent:
					input.parent && parentAuthor
						? ({ did: parentAuthor, rkey: input.parent } as never)
						: undefined,
				space: input.channel,
				attachments: attached as never,
				suppressedEmbeds: input.suppressedEmbeds as never,
			});

			await records.createInSpace(
				{ space: input.channel, collection: MESSAGE_COLLECTION, rkey },
				record as unknown as Record<string, unknown>,
			);

			const view = viewOf({
				channel: input.channel,
				rkey,
				text: input.text,
				facets: input.facets,
				createdAt,
				attachments: input.attachments,
				parent,
			});

			if (input.suppressedEmbeds?.length) {
				view.suppressedEmbeds =
					input.suppressedEmbeds as MessageView["suppressedEmbeds"];
			}

			index.put(view);

			return view;
		},

		editMessage: async (input: {
			channel: SpaceRef;
			rkey: string;
			text: string;
			facets?: Facet[];
			suppressedEmbeds?: string[];
		}) => {
			const found = index.find(input.channel, input.rkey);
			const space = found?.channel ?? input.channel;
			const current = await readOwn(space, input.rkey);
			const updatedAt = new Date().toISOString();
			const { facets: _facets, ...kept } = current;
			const { suppressedEmbeds: _stored, ...rest } = kept;
			const suppressedEmbeds = input.suppressedEmbeds;
			const base = suppressedEmbeds ? rest : kept;

			await records.putInSpace(
				{
					space,
					collection: MESSAGE_COLLECTION,
					rkey: input.rkey,
				},
				{
					...base,
					text: input.text,
					...(input.facets?.length ? { facets: input.facets } : {}),
					...(suppressedEmbeds?.length ? { suppressedEmbeds } : {}),
					updatedAt,
				},
			);

			const known =
				found ??
				viewOf({
					channel: space,
					rkey: input.rkey,
					text: input.text,
					createdAt:
						typeof current.createdAt === "string"
							? current.createdAt
							: updatedAt,
				});

			const next: MessageView = {
				...known,
				text: input.text,
				updatedAt: updatedAt as Datetime,
			};

			if (input.facets?.length) next.facets = input.facets;
			else delete next.facets;

			if (suppressedEmbeds?.length) {
				next.suppressedEmbeds =
					suppressedEmbeds as MessageView["suppressedEmbeds"];
			} else if (suppressedEmbeds) {
				delete next.suppressedEmbeds;
			}

			index.put(next);

			return next;
		},

		deleteMessage: async (input: { channel: SpaceRef; rkey: string }) => {
			const space =
				index.find(input.channel, input.rkey)?.channel ?? input.channel;

			await records.deleteInSpace({
				space,
				collection: MESSAGE_COLLECTION,
				rkey: input.rkey,
			});

			index.remove(space, input.rkey);
		},

		react: async (input: ReactInput) => {
			const known = index.find(input.channel, input.rkey);
			const author = known?.author.did ?? input.author;

			if (!author) throw messageNotFound("message.react");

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

				await records.createInSpace(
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
				const found = await records.findInSpace(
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

			await records.deleteInSpace({
				space,
				collection: REACTION_COLLECTION,
				rkey,
			});

			reactionKeys.delete(cacheKey);
		},

		setHidden: async (input: {
			channel: SpaceRef;
			rkey: string;
			hidden: boolean;
		}) => {
			const message = require(input.channel, input.rkey, "message.hide");

			const others = message.labels.filter(
				(entry) => entry.val !== HIDDEN_LABEL,
			);

			if (!input.hidden) {
				await unlabel(message, HIDDEN_LABEL);

				return patch(message, { labels: others });
			}

			const applied = await label(message, HIDDEN_LABEL);

			return patch(message, { labels: [...others, applied] });
		},

		setSuppressedEmbeds: async (input: EmbedSuppressionInput) => {
			const message = require(input.channel, input.rkey, "message.embeds");
			const current = await readOwn(message.channel, input.rkey);
			const { suppressedEmbeds: _previous, ...rest } = current;

			await records.putInSpace(
				{
					space: message.channel,
					collection: MESSAGE_COLLECTION,
					rkey: input.rkey,
				},
				input.uris.length > 0
					? { ...rest, suppressedEmbeds: input.uris }
					: rest,
			);

			const next = { ...message } as MessageView;

			if (input.uris.length > 0) {
				next.suppressedEmbeds = input.uris as MessageView["suppressedEmbeds"];
			} else delete next.suppressedEmbeds;

			index.put(next);

			return next;
		},

		setModeratedEmbeds: async (input: EmbedSuppressionInput) => {
			const message = require(input.channel, input.rkey, "message.embeds");

			const others = message.labels.filter(
				(entry) => entry.val !== EMBEDS_SUPPRESSED_LABEL,
			);

			if (others.length !== message.labels.length) {
				await unlabel(message, EMBEDS_SUPPRESSED_LABEL);
			}

			if (input.uris.length === 0) return patch(message, { labels: others });

			const applied = await label(message, EMBEDS_SUPPRESSED_LABEL, input.uris);

			return patch(message, { labels: [...others, applied] });
		},

		forwardMessage: createMessageForward({ records, index, require, viewOf }),

		markRead: createMarkRead(index),
	};
};
