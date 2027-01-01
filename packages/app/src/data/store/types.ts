import type { ColibriError } from "@colibri-social/lib";
import type {
	AttachmentView,
	CategoryView,
	ChannelView,
	CommunityView,
	Did,
	Facet,
	MemberView,
	MessageView,
	ReactionEmojiRef,
	RoleView,
	SpaceRef,
	ThreadView,
} from "@colibri-social/sdk";
import type { OutboxQueue, RateLimits } from "@colibri-social/sdk/outbox";
import type { HideMessagesWindow } from "@colibri-social/sdk/spaces";
import type { Accessor } from "solid-js";
import type { MessageCache } from "../message-cache";
import type { RoleActions } from "../role-store";
import type { ProfileTheme, ThreadAnchor } from "../source";
import type { SpaceCache } from "../space-cache";

export type ProfileDraft = {
	displayName: string;
	description: string;
	pronouns?: string;
	avatar?: File | null;
	banner?: File | null;
	syncBluesky: boolean;
	theme?: ProfileTheme;
	preferredBadge?: string | null;
};

export type ProfileSaveProgress = { avatar?: number; banner?: number };

export type Load<T> = {
	value: Accessor<T | undefined>;
	loading: Accessor<boolean>;
	error: Accessor<ColibriError | undefined>;
	retry: () => Promise<void> | void;
};

export type MutableLoad<T> = Load<T> & {
	update: (change: (current: T) => T) => void;
	refresh: () => Promise<void>;
	peek?: () => T | undefined;
};

export type LoadOptions = { replay?: boolean };

export type UnreadState = {
	hasUnread: boolean;
	mentions: number;
	thread?: "joined" | "other";
};

export type RememberedPane =
	| {
			kind: "thread";
			chat: string;
			channel: string;
			thread: string;
			channelType?: string;
			presentation?: "full";
	  }
	| {
			kind: "threadDraft";
			chat: string;
			channel: string;
			channelType?: string;
			anchor?: string;
	  };

export type PendingMessage = {
	nonce: string;
	rkey: string;
	channel: SpaceRef;
	text: string;
	facets?: Facet[];
	parent?: string;
	attachments?: AttachmentView[];
	uploads?: PendingUpload[];
	suppressedEmbeds?: string[];
	createdAt: string;
	state: "pending" | "failed";
	failure?: string;
};

export type PendingUpload = {
	id: string;
	file: File;
	previewSrc?: string;
	spoiler?: boolean;
	alt?: string;
	progress: number;
	attachment?: AttachmentView;
	failed?: boolean;
};

export type SpaceData = {
	community: CommunityView;
	categories: Load<CategoryView[]>;
	channels: Load<ChannelView[]>;
	roles: Load<RoleView[]>;
	members: Load<MemberView[]>;
	memberByDid: (did: Did) => MemberView | undefined;
	roleByKey: (rkey: string) => RoleView | undefined;
	setMemberRoles: (did: Did, roles: string[]) => Promise<void>;
	kick: (did: Did) => Promise<void>;
	ban: (did: Did, hideMessages?: HideMessagesWindow) => Promise<void>;
	channelBySlug: (slug: string) => ChannelView | undefined;
	isGuestChannel: (space: string) => boolean;
	unread: (slug: string) => UnreadState;
	totals: Accessor<UnreadState>;
} & RoleActions;

export type SendInput = {
	text: string;
	facets?: Facet[];
	parent?: string;
	attachments?: AttachmentView[];
	files?: {
		file: File;
		previewSrc?: string;
		spoiler?: boolean;
		alt?: string;
	}[];
	suppressedEmbeds?: string[];
};

export type ChannelData = {
	channel: SpaceRef;
	messages: Accessor<readonly MessageView[]>;
	pending: Accessor<readonly PendingMessage[]>;
	ready: Accessor<boolean>;
	confirmed: Accessor<boolean>;
	loadError: Accessor<ColibriError | undefined>;
	reload: () => Promise<void>;
	hasOlder: Accessor<boolean>;
	loadingOlder: Accessor<boolean>;
	loadOlder: () => void;
	hasNewer: Accessor<boolean>;
	loadingNewer: Accessor<boolean>;
	loadNewer: () => void;
	jumpToLatest: () => void;
	loadAround: (rkey: string) => Promise<boolean>;
	unreadAfter: Accessor<string | undefined>;
	enter: (fresh: boolean) => string | undefined;
	threads: Load<ThreadView[]>;
	typing: Accessor<readonly Did[]>;
	send: (input: SendInput) => Promise<void>;
	retry: (nonce: string) => Promise<void>;
	discard: (nonce: string) => void;
	edit: (
		rkey: string,
		text: string,
		facets?: Facet[],
		suppressedEmbeds?: string[],
	) => Promise<void>;
	remove: (rkey: string) => Promise<void>;
	react: (
		rkey: string,
		emoji: string,
		add: boolean,
		customEmoji?: ReactionEmojiRef,
	) => Promise<void>;
	setHidden: (rkey: string, hidden: boolean) => Promise<void>;
	setSuppressedEmbeds: (
		rkey: string,
		uris: string[],
		as: "author" | "moderator",
	) => Promise<void>;
	markRead: () => void;
	clearUnreadMarker: () => void;
	createThread: (input: CreateThreadDraft) => Promise<ThreadView>;
	detach: (rkeys: readonly string[]) => MessageView[];
	attach: (messages: readonly MessageView[]) => void;
};

export type CreateThreadDraft = {
	name: string;
	anchor?: ThreadAnchor;
};

export type FeedGap = {
	after: string;
	latest: readonly MessageView[];
	cursor?: string;
};

export type HistoryRange = {
	oldest: string;
	newest: string;
};

export type FeedControl = {
	ensureOpen: () => void;
	refresh: () => Promise<void>;
	refreshIfStale: () => Promise<void>;
	catchUp: () => Promise<void>;
	evict: () => void;
	historyChanged: () => void;
	adoptReadCursor: (cursor: string) => void;
};

export type UnavailableSpace = {
	did: Did;
	managingApp: string;
	host: string;
	name?: string;
	picture?: string;
};

export type DataStoreOptions = {
	cache?: MessageCache;
	spaces?: SpaceCache;
	outbox?: { queue?: OutboxQueue; held?: () => boolean };
	live?: {
		epoch: Accessor<number | undefined>;
		rateLimits?: Accessor<RateLimits | undefined>;
	};
	now?: () => number;
	spaceSetup?: { waitMs?: number; pollMs?: number };
};

export type ReadState = { cursor?: string; hasUnread: boolean };

export type WriteFailure = {
	kind: "send" | "edit" | "delete" | "react";
	code: string;
};

export type Invalidation = {
	layout: boolean;
	roles: boolean;
	community: boolean;
};
