import type {
	Did,
	MessageView,
	ProfileView,
	ReactionEmojiRef,
	ReactionView,
} from "../types.js";
import type { ClientContext } from "./context.js";
import type { Channel } from "./space.js";
import {
	editMessage,
	type MessageInput,
	requireOwn,
	sendMessage,
	write,
} from "./writes.js";

/**
 * A message known by channel, record key and author. Get one from
 * `channel.message()`, or as the result of `send` and `reply`.
 */
export class MessageRef {
	protected context: ClientContext;

	readonly channel: Channel;
	/**
	 * The message's record key.
	 */
	readonly rkey: string;
	/**
	 * The DID of the account that wrote the message.
	 */
	readonly authorDid: string;

	constructor(
		context: ClientContext,
		channel: Channel,
		rkey: string,
		authorDid: string,
	) {
		this.context = context;
		this.channel = channel;
		this.rkey = rkey;
		this.authorDid = authorDid;
	}

	/**
	 * Sends a reply in the same channel, through the outbox.
	 */
	reply = async (input: MessageInput): Promise<MessageRef> => {
		const rkey = await sendMessage(this.context, this.channel.ref, input, {
			did: this.authorDid,
			rkey: this.rkey,
		});

		return new MessageRef(this.context, this.channel, rkey, this.context.did);
	};

	/**
	 * Adds a reaction, through the outbox.
	 */
	react = (emoji: string): Promise<void> => {
		return this.reaction(emoji, true);
	};

	/**
	 * Removes the account's reaction with this emoji, if it has one.
	 */
	unreact = (emoji: string): Promise<void> => {
		return this.reaction(emoji, false);
	};

	/**
	 * Replaces the text and facets, through the outbox. Files are ignored.
	 *
	 * @throws `ColibriError` with code `Forbidden` for someone else's message.
	 */
	edit = async (input: MessageInput): Promise<void> => {
		requireOwn(this.context, this.authorDid, "message.edit");

		await editMessage(this.context, this.channel.ref, this.rkey, input);
	};

	/**
	 * Deletes the message, through the outbox.
	 *
	 * @throws `ColibriError` with code `Forbidden` for someone else's message.
	 */
	delete = async (): Promise<void> => {
		requireOwn(this.context, this.authorDid, "message.delete");

		await write(this.context, {
			t: "delete",
			channel: this.channel.ref,
			rkey: this.rkey,
		});
	};

	/**
	 * Hides the message for everyone in the Space, or shows it again with
	 * `false`.
	 *
	 * Needs the `label.apply` permission, and only works on messages the client
	 * has seen through live events or `channel.messages()`.
	 *
	 * @throws `ColibriError` with code `MessageNotFound` for a message the client
	 * hasn't seen.
	 */
	hide = async (hidden = true): Promise<void> => {
		await this.context.messages.setHidden({
			channel: this.channel.ref,
			rkey: this.rkey,
			hidden,
		});
	};

	private reaction = async (emoji: string, add: boolean): Promise<void> => {
		await write(this.context, {
			t: "react",
			channel: this.channel.ref,
			rkey: this.rkey,
			emoji,
			add,
			author: this.authorDid as Did,
		});
	};
}

/**
 * A message with its content, as handed to event handlers and returned by
 * `channel.messages()`.
 */
export class Message extends MessageRef {
	/**
	 * The message view as the AppView sent it.
	 */
	readonly view: MessageView;
	readonly uri: string;
	readonly text: string;
	readonly facets: MessageView["facets"];
	readonly author: ProfileView;
	readonly createdAt: string;
	readonly updatedAt: string | undefined;
	readonly parent: MessageView["parent"];
	readonly attachments: MessageView["attachments"];
	readonly reactions: ReactionView[];
	readonly labels: MessageView["labels"];
	/**
	 * Whether catch-up delivered the message after a restart, instead of the live
	 * socket.
	 */
	readonly caughtUp: boolean;

	constructor(
		context: ClientContext,
		channel: Channel,
		view: MessageView,
		caughtUp = false,
	) {
		super(context, channel, view.rkey, view.author.did);

		this.view = view;
		this.uri = view.uri;
		this.text = view.text;
		this.facets = view.facets;
		this.author = view.author;
		this.createdAt = view.createdAt;
		this.updatedAt = view.updatedAt;
		this.parent = view.parent;
		this.attachments = view.attachments;
		this.reactions = view.reactions;
		this.labels = view.labels;
		this.caughtUp = caughtUp;
	}

	/**
	 * Whether the signed-in account wrote the message.
	 */
	get isOwn(): boolean {
		return this.authorDid === this.context.did;
	}
}

export type ReactionInit = {
	message: MessageRef;
	emoji: string;
	customEmoji?: ReactionEmojiRef;
	actor: Did;
};

/**
 * A reaction on a message.
 */
export class Reaction {
	private context: ClientContext;

	readonly message: MessageRef;
	readonly channel: Channel;
	readonly emoji: string;
	readonly customEmoji: ReactionEmojiRef | undefined;
	/**
	 * The DID of the account that reacted.
	 */
	readonly actor: Did;

	constructor(context: ClientContext, init: ReactionInit) {
		this.context = context;
		this.message = init.message;
		this.channel = init.message.channel;
		this.emoji = init.emoji;
		this.customEmoji = init.customEmoji;
		this.actor = init.actor;
	}

	/**
	 * Removes the reaction.
	 *
	 * @throws `ColibriError` with code `Forbidden` for someone else's reaction.
	 */
	remove = async (): Promise<void> => {
		requireOwn(this.context, this.actor, "reaction.delete");

		await this.message.unreact(this.emoji);
	};
}
