import {
	asSpaceRef,
	channelSpaceRef,
	colibri,
	parseSpace,
	spaceAuthority,
} from "@colibri-social/lib";
import {
	type ChannelView,
	type MemberView,
	type MessageView,
	type ProfileView,
	TEXT_CHANNEL,
} from "../types.js";
import type { ClientContext } from "./context.js";
import { Message, MessageRef } from "./message.js";
import { createMessage, type MessageInput } from "./writes.js";

export type MessagePageOptions = {
	limit?: number;
	cursor?: string;
	reverse?: boolean;
	around?: string;
};

export type MessagePage = {
	messages: Message[];
	cursor: string | undefined;
	forwardCursor: string | undefined;
};

export class Channel {
	private context: ClientContext;

	readonly ref: string;
	readonly space: Space;

	constructor(context: ClientContext, ref: string) {
		const community = spaceAuthority(ref);

		if (!community) {
			throw new TypeError(
				`expected a channel reference, got ${JSON.stringify(ref)}`,
			);
		}

		this.context = context;
		this.ref = asSpaceRef(ref);
		this.space = context.space(community);
	}

	send = async (input: MessageInput): Promise<MessageRef> => {
		const rkey = await createMessage(this.context, this.ref, input);

		return new MessageRef(this.context, this, rkey, this.context.did);
	};

	message = (rkey: string, author = this.context.did): MessageRef => {
		return new MessageRef(this.context, this, rkey, author);
	};

	messages = async (options: MessagePageOptions = {}): Promise<MessagePage> => {
		const output = await this.context.transport.query(
			colibri.channel.listMessages.main,
			{
				params: {
					channel: this.ref,
					limit: options.limit,
					cursor: options.cursor,
					reverse: options.reverse,
					around: options.around,
				},
			},
		);

		return {
			messages: (output.messages as MessageView[]).map(
				(view) => new Message(this.context, this, view),
			),
			cursor: output.cursor,
			forwardCursor: output.forwardCursor,
		};
	};
}

export class Space {
	private context: ClientContext;

	readonly did: string;

	constructor(context: ClientContext, did: string) {
		this.context = context;
		this.did = did;
	}

	channel = (refOrKey: string): Channel => {
		if (parseSpace(refOrKey)) return this.context.channel(refOrKey);

		const ref = channelSpaceRef(this.did, TEXT_CHANNEL, refOrKey);

		if (!ref) {
			throw new TypeError(
				`expected a channel key, got ${JSON.stringify(refOrKey)}`,
			);
		}

		return this.context.channel(ref);
	};

	channels = async (): Promise<ChannelView[]> => {
		const output = await this.context.transport.query(
			colibri.community.listChannels.main,
			{
				params: { community: this.did },
			},
		);

		return output.channels as ChannelView[];
	};

	watch = () => {
		this.context.live.watchSpace(this.did);
	};

	unwatch = () => {
		this.context.live.unwatchSpace(this.did);
	};

	get watched(): boolean {
		return this.context.live.watchedSpaces().includes(this.did);
	}
}

export class Member {
	readonly space: Space;
	readonly view: MemberView;
	readonly did: string;
	readonly actor: ProfileView;
	readonly roles: MemberView["roles"];
	readonly joinedAt: MemberView["joinedAt"];
	readonly nickname: MemberView["nickname"];

	constructor(space: Space, view: MemberView) {
		this.space = space;
		this.view = view;
		this.did = view.actor.did;
		this.actor = view.actor;
		this.roles = view.roles;
		this.joinedAt = view.joinedAt;
		this.nickname = view.nickname;
	}
}
