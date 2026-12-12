import type {
	AttachmentView,
	Did,
	Facet,
	MessageLabelValue,
	MessageView,
	ReactionEmojiRef,
	SpaceRef,
} from "../types.js";

/**
 * One page of a channel's history.
 */
export type MessagePage = {
	items: MessageView[];
	/**
	 * Pass as `cursor` for the next page. Missing on the last page. It's the
	 * placement of the page's last message, see `placementOf`.
	 */
	cursor?: string;
	/**
	 * Set on an `around` page when newer messages remain.
	 * Pass it as `cursor` with `reverse: true` to page towards them.
	 */
	forwardCursor?: string;
};

/**
 * Parameters of `messages.list()`.
 */
export type ListMessagesParams = {
	channel: SpaceRef;
	/**
	 * Messages per page, from 1 to 100. Defaults to 50.
	 */
	limit?: number;
	cursor?: string;
	/**
	 * Returns the oldest messages first.
	 */
	reverse?: boolean;
	/**
	 * Centres the page on the message with this record key, or on this
	 * placement when no message has that key. `cursor` and `reverse` are
	 * ignored when it's set.
	 */
	around?: string;
};

/**
 * A message to send.
 */
export type SendMessageInput = {
	channel: SpaceRef;
	/**
	 * The record key to use. Defaults to a new TID.
	 */
	rkey?: string;
	text: string;
	facets?: Facet[];
	/**
	 * The record key of the message this one replies to.
	 */
	parent?: string;
	/**
	 * The DID of the parent's author, for a parent the index doesn't know.
	 */
	parentAuthor?: Did;
	/**
	 * Attachment views from `uploads.attach()`.
	 */
	attachments?: AttachmentView[];
	/**
	 * Links whose previews stay hidden.
	 */
	suppressedEmbeds?: string[];
};

/**
 * New content for one of the account's messages.
 */
export type EditMessageInput = {
	channel: SpaceRef;
	rkey: string;
	text: string;
	facets?: Facet[];
	suppressedEmbeds?: string[];
};

/**
 * A message, by channel and record key.
 */
export type MessageTarget = {
	channel: SpaceRef;
	rkey: string;
};

/**
 * A reaction to add or remove.
 */
export type ReactInput = {
	channel: SpaceRef;
	rkey: string;
	/**
	 * The emoji, or the shortcode of a custom emoji.
	 */
	emoji: string;
	customEmoji?: ReactionEmojiRef;
	/**
	 * `true` adds the reaction and `false` removes it.
	 */
	add: boolean;
	/**
	 * The DID of the message's author, for a message the index doesn't know.
	 */
	author?: Did;
	/**
	 * The record key of the reaction record, when it's known.
	 */
	reaction?: string;
};

/**
 * A message to forward into another channel.
 */
export type ForwardInput = {
	/**
	 * The channel the message is in.
	 */
	from: SpaceRef;
	rkey: string;
	/**
	 * The channel to forward it to.
	 */
	to: SpaceRef;
	/**
	 * A comment sent with the forwarded message.
	 */
	text?: string;
	facets?: Facet[];
	/**
	 * The record key of the new message. Defaults to a new TID.
	 */
	forwardRkey?: string;
	/**
	 * The message to forward, for one the index doesn't know.
	 */
	message?: MessageView;
};

/**
 * Link previews to hide on a message.
 */
export type EmbedSuppressionInput = {
	channel: SpaceRef;
	rkey: string;
	uris: string[];
};

/**
 * Whether a message is hidden from the Space.
 */
export type HiddenInput = {
	channel: SpaceRef;
	rkey: string;
	hidden: boolean;
	/**
	 * A human-readable reason.
	 */
	reason?: string;
};

/**
 * Input for `messages.setLabel`.
 */
export type LabelInput = {
	channel: SpaceRef;
	rkey: string;
	label: MessageLabelValue;
	/**
	 * `true` applies the label, `false` removes it.
	 */
	applied: boolean;
	/**
	 * A human-readable reason, kept with the label.
	 */
	reason?: string;
};
