import type { EmojiCatalogView, EmojiLibraryView } from "./emoji/model.js";
import type { Preferences } from "./preferences/types.js";
import type {
	BridgedReactor,
	CategoryView,
	ChannelView,
	CommunityView,
	Datetime,
	Did,
	MemberView,
	MessageView,
	ModerationView,
	NotificationView,
	Presence,
	ProfileView,
	ReactionEmojiRef,
	RoleView,
	SpaceRef,
	ThreadView,
	VoiceState,
} from "./types.js";

/**
 * The collection of message records.
 */
export const MESSAGE_COLLECTION = "social.colibri.beta.message";

/**
 * Tells moderators that a Space's applications, bans or invitations
 * changed. Refetch the named list.
 */
export type AccessEvent = {
	$type: "accessEvent";
	community: Did;
	kind: "applications" | "bans" | "invitations";
};

/**
 * Carries the new emoji catalog of a Space or account.
 */
export type EmojiEvent = {
	$type: "emojiEvent";
	catalog: EmojiCatalogView;
};

/**
 * Carries the account's new emoji library.
 */
export type EmojiLibraryEvent = {
	$type: "emojiLibraryEvent";
	library: EmojiLibraryView;
};

/**
 * Every event the live socket delivers, told apart by `$type`.
 *
 * `*RemovedEvent` types report a deletion by key only.
 * `*InvalidatedEvent` types report a change without the new view.
 * `historyEvent` reports that a bridge imported earlier messages into a
 * channel. `oldest` and `newest` are the lowest and highest record keys among
 * them. Fetch that range with `listMessages` to see the messages.
 */
export type LiveEvent =
	| AccessEvent
	| EmojiEvent
	| EmojiLibraryEvent
	| { $type: "viewerEvent"; profile: ProfileView }
	| {
			$type: "messageEvent";
			event: "create" | "update" | "delete";
			channel: SpaceRef;
			message?: MessageView;
			rkey?: string;
			imported?: true;
	  }
	| {
			$type: "historyEvent";
			channel: SpaceRef;
			oldest: string;
			newest: string;
	  }
	| { $type: "messagesMovedEvent"; space: SpaceRef; rkeys: string[] }
	| {
			$type: "reactionEvent";
			event: "create" | "delete";
			channel: SpaceRef;
			target: { did: Did; rkey: string };
			emoji: string;
			customEmoji?: ReactionEmojiRef;
			actor: Did;
			bridged?: BridgedReactor;
	  }
	| { $type: "presenceEvent"; did: Did; presence: Presence }
	| { $type: "typingEvent"; did: Did; channel: SpaceRef }
	| { $type: "voiceActivityEvent"; did: Did; speaking: boolean }
	| {
			$type: "voiceStateEvent";
			did: Did;
			channel: SpaceRef;
			voice?: VoiceState;
	  }
	| { $type: "notificationEvent"; notification: NotificationView }
	| {
			$type: "threadEvent";
			event: "create" | "update" | "delete";
			thread: ThreadView;
	  }
	| { $type: "threadRemovedEvent"; space: SpaceRef; channel?: SpaceRef }
	| {
			$type: "messageLabelEvent";
			event: "create" | "negate";
			space: SpaceRef;
			subject: { did: Did; rkey: string };
			val: string;
			src: Did;
	  }
	| {
			$type: "channelEvent";
			event: "create" | "update" | "delete";
			community: Did;
			channel: ChannelView;
	  }
	| {
			$type: "categoryEvent";
			event: "create" | "update" | "delete";
			community: Did;
			category: CategoryView;
	  }
	| {
			$type: "communityEvent";
			event: "create" | "update" | "delete";
			community: CommunityView;
	  }
	| {
			$type: "roleEvent";
			event: "create" | "update" | "delete";
			community: Did;
			role: RoleView;
	  }
	| { $type: "channelRemovedEvent"; community: Did; channel: SpaceRef }
	| { $type: "categoryRemovedEvent"; community: Did; rkey: string }
	| { $type: "roleRemovedEvent"; community: Did; rkey: string }
	| { $type: "communityRemovedEvent"; community: Did }
	| { $type: "layoutInvalidatedEvent"; community: Did }
	| { $type: "rolesInvalidatedEvent"; community: Did }
	| { $type: "communityInvalidatedEvent"; community: Did }
	| {
			$type: "memberRolesEvent";
			community: Did;
			subject: Did;
			roles: string[];
	  }
	| { $type: "memberJoinEvent"; community: Did; member: MemberView }
	| { $type: "memberUpdateEvent"; community: Did; member: MemberView }
	| { $type: "memberLeaveEvent"; community: Did; subject: Did }
	| { $type: "moderationEvent"; community: Did; entry: ModerationView }
	| {
			$type: "bridgeUpdateEvent";
			event: "rooms" | "backfill";
			community: Did;
			registration: string;
			channel?: SpaceRef;
	  }
	| {
			$type: "seenEvent";
			channel?: SpaceRef;
			message?: { did: Did; rkey: string };
			unread: number;
			seenAt: Datetime;
			clearedAt?: Datetime;
	  }
	| {
			$type: "readCursorEvent";
			community: Did;
			cursors: { channel: string; cursor: string }[];
	  }
	| { $type: "preferencesEvent"; preferences: Preferences }
	| {
			$type: "rateLimitedEvent";
			channel: SpaceRef;
			collection: string;
			rkey: string;
			scope: "channel" | "space" | "global";
			windowMs: number;
			limit: number;
	  }
	| {
			$type: "communityProgressEvent";
			step: string;
			completed: number;
			total: number;
			community?: Did;
			message?: string;
	  };
