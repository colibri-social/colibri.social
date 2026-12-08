import type { ProfileView } from "../types.js";
import type { Message, MessageRef, Reaction } from "./message.js";
import type { Channel, Member, MemberRef, Space } from "./space.js";

/**
 * A ban, kick or unban from a Space's moderation log.
 */
export type ModerationAction = {
	space: Space;
	/**
	 * The member the action was taken against.
	 */
	member: MemberRef;
	/**
	 * The profile of the member the action was taken against.
	 */
	profile: ProfileView;
	reason: string | undefined;
	/**
	 * The DID of the moderator.
	 */
	by: string;
	createdAt: string;
};

/**
 * A message a moderator hid or showed again.
 */
export type MessageHiddenEvent = {
	message: MessageRef;
	/**
	 * `true` when the message was hidden, `false` when it was shown again.
	 */
	hidden: boolean;
	/**
	 * The DID of the account that applied or removed the label.
	 */
	by: string;
};

/**
 * Events a `ColibriClient` can emit.
 */
export type ClientEvents = {
	/**
	 * A new message, live or delivered by catch-up after a restart.
	 */
	message: Message;
	/**
	 * An edited message.
	 */
	messageUpdate: Message;
	/**
	 * A deleted message. Only its channel and record key are known.
	 */
	messageDelete: { channel: Channel; rkey: string };
	/**
	 * A reaction someone added.
	 */
	reactionAdd: Reaction;
	/**
	 * A reaction someone removed.
	 */
	reactionRemove: Reaction;
	/**
	 * A member who joined a watched Space.
	 */
	memberJoin: Member;
	/**
	 * A member whose roles or nickname changed.
	 */
	memberUpdate: Member;
	/**
	 * A member who left a Space or was removed from it.
	 */
	memberLeave: { space: Space; did: string };
	/**
	 * A member banned from a watched Space. Needs the `moderation.viewLog`
	 * permission. The ban also arrives as `memberLeave`.
	 */
	memberBan: ModerationAction;
	/**
	 * A member kicked from a watched Space. Needs the `moderation.viewLog`
	 * permission. The kick also arrives as `memberLeave`.
	 */
	memberKick: ModerationAction;
	/**
	 * A lifted ban in a watched Space. Needs the `moderation.viewLog`
	 * permission.
	 */
	memberUnban: ModerationAction;
	/**
	 * A message a moderator hid or showed again.
	 */
	messageHidden: MessageHiddenEvent;
	/**
	 * A new channel, with its view already known.
	 */
	channelCreate: Channel;
	/**
	 * A changed channel, such as a rename or new overrides.
	 */
	channelUpdate: Channel;
	/**
	 * A deleted channel. Its view stays readable during the handler call.
	 */
	channelDelete: Channel;
	/**
	 * An error thrown by another event handler.
	 * Without an `error` handler, these errors are logged.
	 */
	error: unknown;
};
