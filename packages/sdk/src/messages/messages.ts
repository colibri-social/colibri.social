import {
	buildMessageRecord,
	ColibriError,
	colibri,
	nextTid,
} from "@colibri-social/lib";
import { MESSAGE_COLLECTION } from "../events.js";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import {
	type Datetime,
	type Did,
	EMBEDS_SUPPRESSED_LABEL,
	HIDDEN_LABEL,
	type MessageView,
	type ProfileView,
	type SpaceRef,
} from "../types.js";
import { AttachmentRegistry } from "../uploads/attachments.js";
import { createMessageForward } from "./forward.js";
import { createMessageLabels } from "./labels.js";
import { MessageIndex } from "./message-index.js";
import { createReactions } from "./reactions.js";
import type {
	EditMessageInput,
	EmbedSuppressionInput,
	ForwardInput,
	HiddenInput,
	LabelInput,
	ListMessagesParams,
	MessagePage,
	MessageTarget,
	ReactInput,
	SendMessageInput,
} from "./types.js";
import { type MessageViewInput, messageViewOf } from "./view.js";

/**
 * Options for `new Messages()`.
 */
export type MessagesOptions = {
	transport: Transport;
	records: Records;
	/**
	 * Turns attachment views into blobs. Share it with `Uploads` so messages
	 * can carry what `uploads.attach` returned.
	 */
	attachments?: AttachmentRegistry;
	/**
	 * The messages the service knows. Created by default.
	 */
	index?: MessageIndex;
	/**
	 * The signed-in account's profile, used as the author of the views that
	 * writes return. A placeholder is used without it.
	 */
	viewer?: () => ProfileView | undefined;
};

const messageNotFound = (method: string) => {
	return new ColibriError({ code: "MessageNotFound", method });
};

const placeholderViewer = (did: string): ProfileView => {
	return {
		did: did as Did,
		handle: "handle.invalid" as ProfileView["handle"],
		displayName: did,
		isBot: false,
		syncBluesky: false,
	};
};

/**
 * Reads channels and writes messages, reactions and moderation labels.
 *
 * Every write updates `index` and returns the message view it produces.
 * Writes here run once. Put them through an `Outbox` to retry them.
 */
export class Messages {
	private transport: Transport;
	private records: Records;
	private attachments: AttachmentRegistry;
	private viewer: () => ProfileView | undefined;
	private labels: ReturnType<typeof createMessageLabels>;
	private reactions: ReturnType<typeof createReactions>;
	private forwarder: (input: ForwardInput) => Promise<MessageView>;

	/**
	 * The messages the service has seen through `list`, writes and
	 * `index.observe`.
	 */
	readonly index: MessageIndex;

	constructor(options: MessagesOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.attachments = options.attachments ?? new AttachmentRegistry();
		this.index = options.index ?? new MessageIndex();
		this.viewer = options.viewer ?? (() => undefined);
		this.labels = createMessageLabels(options.transport);

		this.reactions = createReactions({
			records: options.records,
			index: this.index,
		});

		this.forwarder = createMessageForward({
			records: this.records,
			index: this.index,
			require: this.require,
			viewOf: this.viewOf,
		});
	}

	/**
	 * Fetches a page of a channel's history, newest first unless `reverse` is
	 * set.
	 */
	list = async (params: ListMessagesParams): Promise<MessagePage> => {
		const result = await this.transport.query(
			colibri.channel.listMessages.main,
			{
				params: {
					channel: params.channel,
					limit: params.limit,
					cursor: params.cursor,
					reverse: params.reverse,
					around: params.around,
				},
			},
		);

		const items = result.messages as MessageView[];

		for (const message of items) this.index.put(message);

		return {
			items,
			...(result.cursor ? { cursor: result.cursor } : {}),
			...(result.forwardCursor ? { forwardCursor: result.forwardCursor } : {}),
		};
	};

	/**
	 * Sends a message.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` when `parent` is set and
	 * neither the index nor `parentAuthor` knows its author.
	 * @throws `ColibriError` with code `UploadFailed` for an attachment the
	 * registry doesn't know.
	 */
	send = async (input: SendMessageInput): Promise<MessageView> => {
		const rkey = input.rkey ?? nextTid();
		const createdAt = new Date().toISOString();

		const parent = input.parent
			? this.index.get(input.channel, input.parent)
			: undefined;

		const parentAuthor = parent?.author.did ?? input.parentAuthor;

		if (input.parent && !parentAuthor) {
			throw messageNotFound("message.parent");
		}

		const attached = this.attachments.resolve(input.attachments);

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

		await this.records.space.create(
			{ space: input.channel, collection: MESSAGE_COLLECTION, rkey },
			record as unknown as Record<string, unknown>,
		);

		const view = this.viewOf({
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

		this.index.put(view);

		return view;
	};

	/**
	 * Replaces the text and facets of one of the account's messages and keeps
	 * the rest of the record.
	 */
	edit = async (input: EditMessageInput): Promise<MessageView> => {
		const found = this.index.find(input.channel, input.rkey);
		const space = found?.channel ?? input.channel;
		const current = await this.readOwn(space, input.rkey);
		const updatedAt = new Date().toISOString();
		const { facets: _facets, ...kept } = current;
		const { suppressedEmbeds: _stored, ...rest } = kept;
		const suppressedEmbeds = input.suppressedEmbeds;
		const base = suppressedEmbeds ? rest : kept;

		await this.records.space.put(
			{ space, collection: MESSAGE_COLLECTION, rkey: input.rkey },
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
			this.viewOf({
				channel: space,
				rkey: input.rkey,
				text: input.text,
				createdAt:
					typeof current.createdAt === "string" ? current.createdAt : updatedAt,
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

		this.index.put(next);

		return next;
	};

	/**
	 * Deletes one of the account's messages.
	 */
	delete = async (input: MessageTarget): Promise<void> => {
		const space =
			this.index.find(input.channel, input.rkey)?.channel ?? input.channel;

		await this.records.space.delete({
			space,
			collection: MESSAGE_COLLECTION,
			rkey: input.rkey,
		});

		this.index.remove(space, input.rkey);
	};

	/**
	 * Adds or removes a reaction. Removing one that doesn't exist succeeds.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` when the index doesn't
	 * know the message and `author` is missing.
	 */
	react = (input: ReactInput): Promise<void> => {
		return this.reactions.react(input);
	};

	/**
	 * Hides a message for everyone in the Space with a moderation label, or
	 * removes the label. Needs the `label.apply` permission.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` when the index doesn't
	 * know the message.
	 */
	setHidden = (input: HiddenInput): Promise<MessageView> => {
		const { hidden, ...rest } = input;

		return this.applyLabel(
			{ ...rest, label: HIDDEN_LABEL, applied: hidden },
			"message.hide",
		);
	};

	/**
	 * Applies or removes a moderation label on a message: `hidden` or
	 * `embeds-suppressed`. Needs the `label.apply` permission.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` when the index doesn't
	 * know the message.
	 */
	setLabel = (input: LabelInput): Promise<MessageView> => {
		return this.applyLabel(input, "message.label");
	};

	/**
	 * Sets the link previews the author hides on one of the account's messages.
	 *
	 * @param input `uris` lists the links whose previews are hidden. An empty
	 * list shows them all.
	 * @throws `ColibriError` with code `MessageNotFound` when the index doesn't
	 * know the message.
	 */
	setSuppressedEmbeds = async (
		input: EmbedSuppressionInput,
	): Promise<MessageView> => {
		const message = this.require(input.channel, input.rkey, "message.embeds");
		const current = await this.readOwn(message.channel, input.rkey);
		const { suppressedEmbeds: _previous, ...rest } = current;

		await this.records.space.put(
			{
				space: message.channel,
				collection: MESSAGE_COLLECTION,
				rkey: input.rkey,
			},
			input.uris.length > 0 ? { ...rest, suppressedEmbeds: input.uris } : rest,
		);

		const next = { ...message } as MessageView;

		if (input.uris.length > 0) {
			next.suppressedEmbeds = input.uris as MessageView["suppressedEmbeds"];
		} else delete next.suppressedEmbeds;

		this.index.put(next);

		return next;
	};

	/**
	 * Hides link previews on someone else's message with a moderation label.
	 * Needs the `label.apply` permission.
	 *
	 * @param input `uris` lists the links whose previews are hidden. An empty
	 * list shows them all.
	 * @throws `ColibriError` with code `MessageNotFound` when the index doesn't
	 * know the message.
	 */
	setModeratedEmbeds = async (
		input: EmbedSuppressionInput,
	): Promise<MessageView> => {
		const message = this.require(input.channel, input.rkey, "message.embeds");

		const others = message.labels.filter(
			(entry) => entry.val !== EMBEDS_SUPPRESSED_LABEL,
		);

		if (others.length !== message.labels.length) {
			await this.labels.unlabel(message, EMBEDS_SUPPRESSED_LABEL);
		}

		if (input.uris.length === 0) return this.patch(message, { labels: others });

		const applied = await this.labels.label(message, EMBEDS_SUPPRESSED_LABEL, {
			scope: input.uris,
		});

		return this.patch(message, { labels: [...others, applied] });
	};

	/**
	 * Forwards a message into another channel, with an optional comment.
	 * Attachments are downloaded and uploaded again for the target Space.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` when `message` is
	 * missing and the index doesn't know the source.
	 */
	forward = (input: ForwardInput): Promise<MessageView> => {
		return this.forwarder(input);
	};

	private viewOf = (input: MessageViewInput): MessageView => {
		return messageViewOf(
			this.viewer() ?? placeholderViewer(this.transport.did),
			input,
		);
	};

	private require = (
		channel: SpaceRef,
		rkey: string,
		method: string,
	): MessageView => {
		const message = this.index.find(channel, rkey);

		if (!message) throw messageNotFound(method);

		return message;
	};

	private applyLabel = async (
		input: LabelInput,
		method: string,
	): Promise<MessageView> => {
		const message = this.require(input.channel, input.rkey, method);
		const others = message.labels.filter((entry) => entry.val !== input.label);

		if (!input.applied) {
			await this.labels.unlabel(message, input.label);

			return this.patch(message, { labels: others });
		}

		const applied = await this.labels.label(message, input.label, {
			reason: input.reason,
		});

		return this.patch(message, { labels: [...others, applied] });
	};

	private patch = (message: MessageView, next: Partial<MessageView>) => {
		const merged = { ...message, ...next } as MessageView;

		this.index.put(merged);

		return merged;
	};

	private readOwn = async (channel: SpaceRef, rkey: string) => {
		const stored = await this.records.space.get({
			space: channel,
			collection: MESSAGE_COLLECTION,
			rkey,
		});

		return (stored.value ?? {}) as Record<string, unknown>;
	};
}
