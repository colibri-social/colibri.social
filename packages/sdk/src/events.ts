import type { EmojiCatalogView, EmojiLibraryView } from "./emoji/model.js";
import type { Preferences } from "./preferences/types.js";
import type {
	CategoryView,
	ChannelView,
	CommunityView,
	Datetime,
	Did,
	MemberView,
	MessageView,
	NotificationView,
	Presence,
	ProfileView,
	ReactionEmojiRef,
	RoleView,
	SpaceRef,
	ThreadView,
	VoiceState,
} from "./types.js";

export const MESSAGE_COLLECTION = "social.colibri.beta.message";

export type AccessEvent = {
	$type: "accessEvent";
	community: Did;
	kind: "applications" | "bans" | "invitations";
};

export type EmojiEvent = {
	$type: "emojiEvent";
	catalog: EmojiCatalogView;
};

export type EmojiLibraryEvent = {
	$type: "emojiLibraryEvent";
	library: EmojiLibraryView;
};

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
	| { $type: "messagesMovedEvent"; space: SpaceRef; rkeys: string[] }
	| {
			$type: "reactionEvent";
			event: "create" | "delete";
			channel: SpaceRef;
			target: { did: Did; rkey: string };
			emoji: string;
			customEmoji?: ReactionEmojiRef;
			actor: Did;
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
			$type: "communityProgressEvent";
			step: string;
			completed: number;
			total: number;
			community?: Did;
			message?: string;
	  };
