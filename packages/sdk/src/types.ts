import type { social } from "@colibri-social/lexicons";

/**
 * A Colibri profile as the AppView returns it.
 */
export type ProfileView = social.colibri.beta.actor.defs.ProfileView;
export type Presence = social.colibri.beta.actor.defs.Presence;
export type Status = social.colibri.beta.actor.defs.Status;
export type VoiceState = social.colibri.beta.actor.defs.VoiceState;

const CUSTOM_EMOJI_POLICIES = ["all", "local", "none"] as const;

/**
 * Which custom emoji render in a Space: from anywhere, only the Space's
 * own, or none.
 */
export type CustomEmojiPolicy = (typeof CUSTOM_EMOJI_POLICIES)[number];
/**
 * Which handle a Space header shows: the owner's, the hosting account's,
 * or none.
 */
export type HandleChipPolicy = "owner" | "host" | "none";
export type MigrationInfo = social.colibri.beta.community.defs.MigrationInfo;

/**
 * A Space as the AppView returns it. `viewer` holds the account's
 * membership, roles and permissions in it.
 */
export type CommunityView = social.colibri.beta.community.defs.CommunityView & {
	customEmoji?: CustomEmojiPolicy | (string & {});
	hideOwnerBadge?: boolean;
	handleChip?: HandleChipPolicy | (string & {});
};

export type MigrationProgressView =
	social.colibri.beta.community.defs.MigrationProgress;

export type LegacyCommunityView =
	social.colibri.beta.community.defs.LegacyCommunityView;

export type CategoryView = social.colibri.beta.community.defs.CategoryView;
export type PermissionOverride = social.colibri.beta.defs.PermissionOverride;
export type InvitationView = social.colibri.beta.community.defs.InvitationView;

export type ApplicationView =
	social.colibri.beta.community.defs.ApplicationView;

export type BannedActorView =
	social.colibri.beta.community.defs.BannedActorView;

/**
 * An entry in a Space's moderation log.
 */
export type ModerationView = social.colibri.beta.community.defs.ModerationView;

export type ChannelView = social.colibri.beta.community.defs.ChannelView;
export type RoleView = social.colibri.beta.community.defs.RoleView;
export type MemberView = social.colibri.beta.community.defs.MemberView;

/**
 * A message as the AppView returns it. `forward` is set when the message
 * forwards another one.
 */
export type MessageView = social.colibri.beta.channel.defs.MessageView & {
	forward?: ForwardView;
};

export type DeletedMessageView =
	social.colibri.beta.channel.defs.DeletedMessageView;

export type AttachmentView = social.colibri.beta.channel.defs.AttachmentView;
export type ReactionEmojiRef = social.colibri.beta.richtext.facet.CustomEmoji;
export type ReactionView = social.colibri.beta.channel.defs.ReactionView;
export type BridgedReactor = social.colibri.beta.bridge.defs.BridgedReactor;

export type ForwardView = social.colibri.beta.channel.defs.ForwardView & {
	embeds?: LinkEmbed[];
};

export type UnreadStatus = social.colibri.beta.channel.defs.UnreadStatus;

export type BridgeRegistrationView =
	social.colibri.beta.bridge.defs.RegistrationView;

export type BridgePairingView = social.colibri.beta.bridge.defs.PairingView;

export type BridgeRemoteRoom = social.colibri.beta.bridge.defs.RemoteRoom & {
	access?: string;
};

export type BridgeLink = social.colibri.beta.bridge.defs.Link;

export type BridgeBackfillStatus =
	social.colibri.beta.bridge.defs.BackfillStatus & { failure?: string };

/**
 * The rooms a bridge sees on the other platform, and when it last
 * reported them.
 */
export type BridgeRoomReport = {
	rooms: BridgeRemoteRoom[];
	updatedAt?: Datetime;
};

export type ThreadView = social.colibri.beta.thread.defs.ThreadView;

export type NotificationView =
	social.colibri.beta.notification.defs.NotificationView;

export type RecordRef = social.colibri.beta.defs.RecordRef;

type EmbedRichSpan = {
	text: string;
	bold?: boolean;
	italic?: boolean;
	href?: string;
};

export type EmbedRichBlock = {
	kind: "paragraph" | "quote" | (string & {});
	spans: EmbedRichSpan[];
};

export type EmbedAuthor = {
	name: string;
	handle?: string;
	url?: string;
	avatar?: string;
};

export type EmbedMedia = {
	kind: "image" | "video" | "gifv" | (string & {});
	url: string;
	previewUrl?: string;
	mimeType?: string;
	width?: number;
	height?: number;
	alt?: string;
};

type EmbedStats = {
	replies?: number;
	reposts?: number;
	likes?: number;
	views?: number;
};

type EmbedQuote = {
	uri: string;
	author: EmbedAuthor;
	body: EmbedRichBlock[];
	media?: EmbedMedia[];
	publishedAt?: string;
	translatedFrom?: string;
};

type EmbedPost = {
	body: EmbedRichBlock[];
	sensitive?: boolean;
	contentWarning?: string;
	stats?: EmbedStats;
	quote?: EmbedQuote;
	translatedFrom?: string;
};

/**
 * A link preview. The extra fields come from richer sources, such as
 * posts on social sites.
 */
export type LinkEmbed = social.colibri.beta.embed.defs.LinkEmbed & {
	themeColor?: string;
	layout?: "summary" | "largeImage" | "player" | (string & {});
	provider?: { name: string; url?: string; icon?: string };
	author?: EmbedAuthor;
	publishedAt?: string;
	media?: EmbedMedia[];
	post?: EmbedPost;
};

export type GifView = social.colibri.beta.embed.defs.GifView;
export type GifCategoryView = social.colibri.beta.embed.defs.GifCategory;
export type Facet = social.colibri.beta.richtext.facet.Main;

/**
 * A DID string, such as `did:plc:...` or `did:web:...`.
 */
export type Did = ProfileView["did"];
/**
 * A reference to a space: a channel, a thread or another space type.
 * SDK methods take and return it as an opaque string.
 */
export type SpaceRef = ChannelView["space"];
/**
 * An ISO 8601 date and time string.
 */
export type Datetime = MessageView["createdAt"];

/**
 * The space type of text channels.
 */
export const TEXT_CHANNEL = "social.colibri.beta.channel.text";
/**
 * The space type of voice channels.
 */
export const VOICE_CHANNEL = "social.colibri.beta.channel.voice";

export type BlueskyPostImage = {
	url: string;
	alt?: string;
	width?: number;
	height?: number;
};

export type BlueskyPostVideo = {
	cid: string;
	did: Did;
	src?: string;
	thumbnail?: string;
	alt?: string;
	width?: number;
	height?: number;
};

export type BlueskyPostFacetFeature =
	| { $type: "app.bsky.richtext.facet#link"; uri: string }
	| { $type: "app.bsky.richtext.facet#mention"; did: string }
	| { $type: "app.bsky.richtext.facet#tag"; tag: string };

export type BlueskyPostFacet = {
	index: { byteStart: number; byteEnd: number };
	features: BlueskyPostFacetFeature[];
};

/**
 * A Bluesky post, as shown in a link preview.
 */
export type BlueskyPostView = {
	url: string;
	author: {
		did: Did;
		handle: string;
		displayName?: string;
		avatar?: string;
		verified?: boolean;
	};
	text: string;
	facets?: BlueskyPostFacet[];
	createdAt: Datetime;
	replyTo?: string;
	images?: BlueskyPostImage[];
	video?: BlueskyPostVideo;
	quote?: BlueskyPostView;
	replyCount?: number;
	repostCount?: number;
	likeCount?: number;
};

/**
 * The label that hides a message's link previews.
 */
export const EMBEDS_SUPPRESSED_LABEL = "embeds-suppressed";

/**
 * The label that hides a message from everyone in the Space.
 */
export const HIDDEN_LABEL = "hidden";

/**
 * A moderation label a message can carry.
 */
export type MessageLabelValue =
	| typeof HIDDEN_LABEL
	| typeof EMBEDS_SUPPRESSED_LABEL;

/**
 * A permission a role or override can grant. `channel.can()` checks one.
 */
export type Permission =
	| "community.admin"
	| "community.manage"
	| "community.delete"
	| "category.create"
	| "category.update"
	| "category.delete"
	| "channel.create"
	| "channel.update"
	| "channel.delete"
	| "channel.view"
	| "message.send"
	| "message.react"
	| "message.attach"
	| "label.apply"
	| "member.kick"
	| "member.ban"
	| "member.unban"
	| "role.manage"
	| "invitation.create"
	| "invitation.delete"
	| "moderation.viewLog"
	| "approval.manage"
	| "voice.moderate"
	| "voice.connect"
	| "voice.speak"
	| "voice.listen"
	| "voice.camera"
	| "voice.screenshare"
	| "voice.chat"
	| "mention.roles"
	| "thread.create"
	| "thread.manage"
	| "thread.move";
