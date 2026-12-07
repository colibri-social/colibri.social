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
	addReaction,
	createMessage,
	deleteMessage,
	editMessage,
	type MessageInput,
	removeReaction,
	requireOwn,
} from "./writes.js";

export class MessageRef {
	protected context: ClientContext;

	readonly channel: Channel;
	readonly rkey: string;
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

	reply = async (input: MessageInput): Promise<MessageRef> => {
		const rkey = await createMessage(this.context, this.channel.ref, input, {
			did: this.authorDid,
			rkey: this.rkey,
		});

		return new MessageRef(this.context, this.channel, rkey, this.context.did);
	};

	react = (emoji: string): Promise<void> => {
		return addReaction(this.context, this.channel.ref, this.target(), emoji);
	};

	unreact = (emoji: string): Promise<boolean> => {
		return removeReaction(this.context, this.channel.ref, this.target(), emoji);
	};

	edit = async (input: MessageInput): Promise<void> => {
		requireOwn(this.context, this.authorDid, "message.edit");

		await editMessage(this.context, this.channel.ref, this.rkey, input);
	};

	delete = async (): Promise<void> => {
		requireOwn(this.context, this.authorDid, "message.delete");

		await deleteMessage(this.context, this.channel.ref, this.rkey);
	};

	private target = () => {
		return { did: this.authorDid, rkey: this.rkey };
	};
}

export class Message extends MessageRef {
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

export class Reaction {
	private context: ClientContext;

	readonly message: MessageRef;
	readonly channel: Channel;
	readonly emoji: string;
	readonly customEmoji: ReactionEmojiRef | undefined;
	readonly actor: Did;

	constructor(context: ClientContext, init: ReactionInit) {
		this.context = context;
		this.message = init.message;
		this.channel = init.message.channel;
		this.emoji = init.emoji;
		this.customEmoji = init.customEmoji;
		this.actor = init.actor;
	}

	remove = async (): Promise<void> => {
		requireOwn(this.context, this.actor, "reaction.delete");

		await this.message.unreact(this.emoji);
	};
}
