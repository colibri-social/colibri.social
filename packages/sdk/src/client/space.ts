import {
	asSpaceRef,
	channelSpaceRef,
	parseSpace,
	spaceAuthority,
} from "@colibri-social/lib";
import type {
	CreateChannelInput,
	CreateInvitationInput,
	CreateRoleInput,
	HideMessagesWindow,
	Paging,
	UpdateChannelInput,
} from "../spaces/types.js";
import {
	type ChannelView,
	type Did,
	type InvitationView,
	type MemberView,
	type Permission,
	type ProfileView,
	type RoleView,
	type SpaceRef,
	TEXT_CHANNEL,
} from "../types.js";
import type { ClientContext } from "./context.js";
import { Message, MessageRef } from "./message.js";
import { type MessageInput, sendMessage } from "./writes.js";

/**
 * Paging options for `channel.messages()`.
 */
export type MessagePageOptions = {
	/**
	 * Messages per page, from 1 to 100. Defaults to 50.
	 */
	limit?: number;
	/**
	 * The `cursor` of the previous page.
	 */
	cursor?: string;
	/**
	 * Returns the oldest messages first.
	 */
	reverse?: boolean;
	/**
	 * Centres the page on the message with this record key, or on this
	 * placement when no message has that key, newest first.
	 * `cursor` and `reverse` are ignored when it's set.
	 */
	around?: string;
};

/**
 * One page of a channel's history.
 */
export type MessagePage = {
	messages: Message[];
	/**
	 * Pass as `cursor` for the next page. Missing on the last page. It's the
	 * placement of the page's last message.
	 */
	cursor: string | undefined;
	/**
	 * Set on an `around` page when newer messages remain.
	 * Pass it as `cursor` with `reverse: true` to page towards them.
	 */
	forwardCursor: string | undefined;
};

/**
 * A channel in a Space. Get one from `client.channel()` or `space.channel()`.
 */
export class Channel {
	private context: ClientContext;

	/**
	 * The channel's `at:space/...` reference.
	 */
	readonly ref: SpaceRef;
	readonly space: Space;

	constructor(context: ClientContext, ref: string) {
		const community = spaceAuthority(ref);

		if (!community) {
			throw new TypeError(
				`expected a channel reference, got ${JSON.stringify(ref)}`,
			);
		}

		this.context = context;
		this.ref = asSpaceRef(ref) as SpaceRef;
		this.space = context.space(community);
	}

	/**
	 * The channel view, once the client knows it. Channels handed to event
	 * handlers are always known. Live events keep it current.
	 */
	get view(): ChannelView | undefined {
		return this.context.channelViews.get(this.ref);
	}

	/**
	 * The channel's name, once the client knows the channel. Names can repeat
	 * across categories, so identify channels by `ref`.
	 */
	get name(): string | undefined {
		return this.view?.name;
	}

	/**
	 * Fetches the channel view and keeps it in `view`.
	 */
	fetch = (): Promise<ChannelView> => {
		return this.context.channelViews.fetch(this.ref);
	};

	/**
	 * Whether the account holds a permission in this channel, after category and
	 * channel overrides. Covers Space-wide permissions such as `member.ban` too.
	 *
	 * Returns `false` while the channel view is unknown. Call `fetch()` first
	 * for a channel no event has delivered yet.
	 */
	can = (permission: Permission): boolean => {
		return this.view?.viewer.permissions?.includes(permission) ?? false;
	};

	/**
	 * Sends a message through the outbox, retrying after short failures.
	 *
	 * @throws The `ColibriError` of a write that fails for good.
	 */
	send = async (input: MessageInput): Promise<MessageRef> => {
		const rkey = await sendMessage(this.context, this.ref, input);

		return new MessageRef(this.context, this, rkey, this.context.did);
	};

	/**
	 * Returns a message in this channel without fetching it.
	 *
	 * @param author The author's DID. Defaults to the signed-in account.
	 */
	message = (rkey: string, author = this.context.did): MessageRef => {
		return new MessageRef(this.context, this, rkey, author);
	};

	/**
	 * Fetches a page of history in channel order, newest first unless
	 * `reverse` is set. Channel order follows each message's `placement`.
	 */
	messages = async (options: MessagePageOptions = {}): Promise<MessagePage> => {
		const page = await this.context.messages.list({
			channel: this.ref,
			...options,
		});

		return {
			messages: page.items.map((view) => new Message(this.context, this, view)),
			cursor: page.cursor,
			forwardCursor: page.forwardCursor,
		};
	};

	/**
	 * Changes the channel's name, description, category or permission overrides.
	 * Needs the `channel.update` permission.
	 */
	update = (
		input: Omit<UpdateChannelInput, "channel">,
	): Promise<ChannelView> => {
		return this.context.spaces.channels.update({ ...input, channel: this.ref });
	};

	/**
	 * Deletes the channel. Needs the `channel.delete` permission.
	 */
	delete = async (): Promise<void> => {
		await this.context.spaces.channels.delete({ channel: this.ref });
	};
}

/**
 * A Space. Get one from `client.space()`. The client doesn't check that it
 * exists.
 */
export class Space {
	private context: ClientContext;

	/**
	 * The Space's DID.
	 */
	readonly did: string;

	constructor(context: ClientContext, did: string) {
		this.context = context;
		this.did = did;
	}

	/**
	 * The client's Space management calls, for anything this class doesn't cover.
	 */
	get spaces(): ClientContext["spaces"] {
		return this.context.spaces;
	}

	private get community(): Did {
		return this.did as Did;
	}

	/**
	 * Returns a channel by its `at:space/...` reference, or by the record key of
	 * a
	 * text channel in this Space.
	 */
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

	/**
	 * Lists the channels the account can see.
	 */
	channels = (): Promise<ChannelView[]> => {
		return this.context.spaces.channels.list(this.community);
	};

	/**
	 * Creates a channel. Needs the `channel.create` permission.
	 */
	createChannel = (
		input: Omit<CreateChannelInput, "community">,
	): Promise<ChannelView> => {
		return this.context.spaces.channels.create({
			...input,
			community: this.community,
		});
	};

	/**
	 * Fetches a page of members. Pass the returned `cursor` for the next page.
	 */
	members = async (paging?: Paging) => {
		const page = await this.context.spaces.members.list(this.community, paging);

		return {
			members: page.items.map((view) => new Member(this, view)),
			cursor: page.cursor,
		};
	};

	/**
	 * Returns a member to moderate, without checking that they belong to the
	 * Space.
	 */
	member = (did: string): MemberRef => {
		return new MemberRef(this, did);
	};

	/**
	 * Lists the Space's roles.
	 */
	roles = (): Promise<RoleView[]> => {
		return this.context.spaces.roles.list(this.community);
	};

	/**
	 * Creates a role. Needs the `role.manage` permission.
	 */
	createRole = (
		input: Omit<CreateRoleInput, "community">,
	): Promise<RoleView> => {
		return this.context.spaces.roles.create({
			...input,
			community: this.community,
		});
	};

	/**
	 * Creates an invitation. Its `code` works with `client.join()`.
	 * Needs the `invitation.create` permission.
	 */
	invite = (
		input: Omit<CreateInvitationInput, "community"> = {},
	): Promise<InvitationView> => {
		return this.context.spaces.access.invite({
			...input,
			community: this.community,
		});
	};

	/**
	 * Lifts a ban. Needs the `member.unban` permission.
	 */
	unban = async (did: string, reason?: string): Promise<void> => {
		await this.context.spaces.members.unban({
			community: this.community,
			subject: did as Did,
			...(reason ? { reason } : {}),
		});
	};

	/**
	 * Starts receiving this Space's events.
	 */
	watch = () => {
		this.context.live.watchSpace(this.did);
	};

	/**
	 * Stops receiving this Space's events.
	 */
	unwatch = () => {
		this.context.live.unwatchSpace(this.did);
	};

	/**
	 * Whether the client receives this Space's events.
	 */
	get watched(): boolean {
		return this.context.live.watchedSpaces().includes(this.did);
	}
}

/**
 * A member of a Space, known by DID. Get one from `space.member()`.
 */
export class MemberRef {
	readonly space: Space;
	/**
	 * The member's DID.
	 */
	readonly did: string;

	constructor(space: Space, did: string) {
		this.space = space;
		this.did = did;
	}

	/**
	 * Removes the member. They can join again. Needs the `member.kick`
	 * permission.
	 */
	kick = async (reason?: string): Promise<void> => {
		await this.space.spaces.members.kick(this.moderation(reason));
	};

	/**
	 * Removes the member and keeps them out. Needs the `member.ban` permission.
	 */
	ban = async (
		reason?: string,
		options: { hideMessages?: HideMessagesWindow } = {},
	): Promise<void> => {
		await this.space.spaces.members.ban({
			...this.moderation(reason),
			...(options.hideMessages ? { hideMessages: options.hideMessages } : {}),
		});
	};

	/**
	 * Replaces the member's roles.
	 *
	 * Needs the `role.manage` permission.
	 *
	 * @param roles Role record keys, as in `RoleView.rkey`.
	 */
	setRoles = async (roles: string[]): Promise<void> => {
		await this.space.spaces.members.setRoles({
			community: this.space.did as Did,
			subject: this.did as Did,
			roles,
		});
	};

	private moderation = (reason?: string) => {
		return {
			community: this.space.did as Did,
			subject: this.did as Did,
			...(reason ? { reason } : {}),
		};
	};
}

/**
 * A member of a Space, with their profile and roles.
 */
export class Member extends MemberRef {
	/**
	 * The member view as the AppView sent it.
	 */
	readonly view: MemberView;
	readonly actor: ProfileView;
	readonly roles: MemberView["roles"];
	readonly joinedAt: MemberView["joinedAt"];
	readonly nickname: MemberView["nickname"];

	constructor(space: Space, view: MemberView) {
		super(space, view.actor.did);

		this.view = view;
		this.actor = view.actor;
		this.roles = view.roles;
		this.joinedAt = view.joinedAt;
		this.nickname = view.nickname;
	}
}
