import type {
	AttachmentView,
	BlueskyPostView,
	BridgePairingView,
	BridgeRegistrationView,
	BridgeRoomReport,
	CategoryView,
	ChannelView,
	CommunityView,
	Datetime,
	Did,
	Facet,
	GifCategoryView,
	GifView,
	LegacyCommunityView,
	LiveEvent,
	MemberView,
	MessageView,
	NotificationView,
	Presence,
	ProfileView,
	ReactionEmojiRef,
	RecordRef,
	RoleView,
	SpaceRef,
	ThreadView,
	UnreadStatus,
	VoiceState,
} from "@colibri-social/sdk";
import type {
	DeletionProgress,
	DeletionResult,
	DeletionStatus,
	TransferOwnershipInput,
	TransferOwnershipOutput,
} from "@colibri-social/sdk/account";
import type {
	EmbedSuppressionInput,
	ForwardInput,
	ListMessagesParams,
	MessagePage,
	ReactInput,
	SendMessageInput,
} from "@colibri-social/sdk/messages";
import type {
	BanInput,
	BridgeTarget,
	CategoryOverrides,
	CategoryTarget,
	CommunityImageKind,
	CreateChannelInput,
	CreateCommunityInput,
	CreateRoleInput,
	CreateThreadInput,
	MemberModerationInput,
	MemberRolesInput,
	MoveMessagesInput,
	MoveMessagesResult,
	Page,
	PutCommunityImageInput,
	RepointInput,
	UpdateBridgeInput,
	UpdateChannelInput,
	UpdateCommunityInput,
	UpdateRoleInput,
	UpdateThreadInput,
} from "@colibri-social/sdk/spaces";
import type { AccessSource } from "./access";
import type { ActivityProvider } from "./activity-source";
import type { LabelerTransport } from "./badges/labeler";
import type { ChannelSummary } from "./channel-summary";
import type { EmojiSource } from "./emoji";
import type { HostingSource } from "./hosting";
import type { PreferenceStore } from "./preferences/store";
import type { SupporterLinkTransport } from "./supporter-link";

export {
	TransferOwnershipError,
	type TransferOwnershipErrorCode,
} from "@colibri-social/sdk/account";
export type {
	ForwardInput,
	ListMessagesParams,
	MessagePage,
	SendMessageInput,
} from "@colibri-social/sdk/messages";
export type {
	CategoryOverrides,
	CommunityImageKind,
	CreateChannelInput,
	CreateCommunityInput,
	CreateRoleInput,
	MemberRolesInput,
	RoleEmojiBadgeInput,
	ThreadAnchor,
	UpdateChannelInput,
	UpdateCommunityInput,
	UpdateRoleInput,
} from "@colibri-social/sdk/spaces";
export {
	MAX_ATTACHMENT_BYTES,
	MAX_ATTACHMENTS,
} from "@colibri-social/sdk/uploads";

export type UnavailableCommunity = { did: Did; managingApp: string };

export type UploadOptions = {
	onProgress?: (fraction: number) => void;
	signal?: AbortSignal;
	destination?: "repo";
	space?: SpaceRef;
};

export type Simulation = { slowNetwork: boolean; offline: boolean };

export type ControlsPreferences = {
	showMessagePreviews: boolean;
	swipeLeftAction: "members" | "threads" | "reply";
	doubleTapEnabled: boolean;
	doubleTapAction: "react" | "editOrReply";
	doubleTapReactionEmoji: string;
	doubleTapReactionCustomEmoji?: string;
	developerMode: boolean;
	confirmVoiceJoin: boolean;
};

export const MAX_MOVE_SUBJECTS = 50;

type VoiceModerationInput = {
	channel: SpaceRef;
	subject: Did;
	muted?: boolean;
	deafened?: boolean;
	disconnect?: boolean;
	moveTo?: SpaceRef;
};

export type ProfileTheme = NonNullable<ProfileView["theme"]>;

type ProfileRecordInput = {
	displayName?: string;
	description?: string;
	pronouns?: string | null;
	avatar?: AttachmentView | null;
	banner?: AttachmentView | null;
	syncBluesky: boolean;
	theme?: ProfileTheme;
	preferredBadge?: string | null;
};

export type ProfileSeed = {
	displayName?: string;
	description?: string;
	pronouns?: string;
	avatar?: Blob;
	banner?: Blob;
	theme?: ProfileTheme;
};

export type ProfileSetup =
	| { complete: true }
	| { complete: false; colibri?: ProfileSeed; bluesky?: ProfileSeed };

export type StatusInput = {
	text?: string;
	emoji?: string;
	customEmoji?: ReactionEmojiRef;
	removeCustomEmoji?: boolean;
	expiresAt?: Datetime;
	removeExpiresAt?: boolean;
	showWhileOffline?: boolean;
	onlineState?: Presence["onlineState"];
};

export const COMMUNITY_NAME_MAX = 32;
export const COMMUNITY_DESCRIPTION_MAX = 256;

export type PushRegistration =
	| {
			provider: "webpush";
			platform: "web";
			endpoint: string;
			p256dh: string;
			auth: string;
	  }
	| { provider: "fcm"; platform: "android"; token: string }
	| {
			provider: "apns";
			platform: "ios" | "macos";
			token: string;
			environment: "sandbox" | "production";
	  };

export type PushUnregistration =
	| { provider: "webpush"; endpoint: string }
	| { provider: "fcm" | "apns"; token: string };

export type DataSource = AccessSource &
	EmojiSource &
	HostingSource & {
		viewer: () => ProfileView;
		updateCommunity: (input: UpdateCommunityInput) => Promise<CommunityView>;
		putCommunityImage: (
			input: PutCommunityImageInput & { file: File },
		) => Promise<CommunityView>;
		deleteCommunityImage: (input: {
			community: Did;
			kind: CommunityImageKind;
		}) => Promise<CommunityView>;
		deleteCommunity: (input: { community: Did }) => Promise<void>;
		leaveCommunity: (input: { community: Did }) => Promise<void>;
		forgetCommunity: (input: { community: Did }) => Promise<void>;
		accountHost: () => Promise<string | undefined>;
		accountIssuer: () => Promise<string | undefined>;
		getDeletionStatus: () => Promise<DeletionStatus>;
		deleteColibriData: (
			onProgress?: (progress: DeletionProgress) => void,
		) => Promise<DeletionResult>;
		transferOwnership: (
			input: TransferOwnershipInput,
		) => Promise<TransferOwnershipOutput>;
		createCommunity: (input: CreateCommunityInput) => Promise<CommunityView>;
		getCommunity: (community: Did) => Promise<CommunityView>;
		listDiscoverable: () => Promise<CommunityView[]>;
		listLegacyCommunities: () => Promise<LegacyCommunityView[]>;
		migrateLegacyCommunity: (community: Did) => Promise<LegacyCommunityView>;
		listBridges: (community: Did) => Promise<BridgeRegistrationView[]>;
		listBridgeRooms: (input: BridgeTarget) => Promise<BridgeRoomReport>;
		getBridgePairing: (code: string) => Promise<BridgePairingView>;
		redeemBridgePairing: (input: {
			community: Did;
			code: string;
		}) => Promise<BridgeRegistrationView>;
		installBridge: (input: {
			community: Did;
			bridge: string;
		}) => Promise<BridgeRegistrationView>;
		updateBridge: (input: UpdateBridgeInput) => Promise<BridgeRegistrationView>;
		revokeBridge: (input: BridgeTarget) => Promise<void>;
		listCommunities: () => Promise<CommunityView[]>;
		unavailableCommunities: () => readonly UnavailableCommunity[];
		listCategories: (community: Did) => Promise<CategoryView[]>;
		listChannels: (community: Did) => Promise<ChannelView[]>;
		listChannelSummaries: (community: Did) => Promise<ChannelSummary[]>;
		listRoles: (community: Did) => Promise<RoleView[]>;
		listMembers: (
			community: Did,
			options?: { limit?: number; cursor?: string },
		) => Promise<Page<MemberView>>;
		listMessages: (params: ListMessagesParams) => Promise<MessagePage>;
		listThreads: (channel: SpaceRef) => Promise<ThreadView[]>;
		getThread: (thread: SpaceRef) => Promise<ThreadView>;
		listThreadMembers: (thread: SpaceRef) => Promise<Did[]>;
		createThread: (input: CreateThreadInput) => Promise<ThreadView>;
		moveMessages: (input: MoveMessagesInput) => Promise<MoveMessagesResult>;
		repoint: (input: RepointInput) => Promise<ThreadView>;
		updateThread: (input: UpdateThreadInput) => Promise<ThreadView>;
		deleteThread: (input: { thread: SpaceRef }) => Promise<void>;
		followThread: (input: {
			thread: SpaceRef;
			follow: boolean;
		}) => Promise<void>;
		createChannel: (input: CreateChannelInput) => Promise<ChannelView>;
		deleteChannel: (input: { channel: SpaceRef }) => Promise<void>;
		updateChannel: (input: UpdateChannelInput) => Promise<ChannelView>;
		createCategory: (
			input: { community: Did; name: string } & CategoryOverrides,
		) => Promise<CategoryView>;
		updateCategory: (
			input: CategoryTarget & { name?: string } & CategoryOverrides,
		) => Promise<CategoryView>;
		deleteCategory: (input: CategoryTarget) => Promise<void>;
		reorderChannels: (input: {
			community: Did;
			category?: string;
			channels: string[];
		}) => Promise<void>;
		reorderCategories: (input: {
			community: Did;
			categories: string[];
		}) => Promise<void>;
		listUnreadStatus: (community: Did) => Promise<UnreadStatus[]>;
		sendMessage: (input: SendMessageInput) => Promise<MessageView>;
		editMessage: (input: {
			channel: SpaceRef;
			rkey: string;
			text: string;
			facets?: Facet[];
			suppressedEmbeds?: string[];
		}) => Promise<MessageView>;
		deleteMessage: (input: {
			channel: SpaceRef;
			rkey: string;
		}) => Promise<void>;
		react: (input: ReactInput) => Promise<void>;
		markRead: (channel: SpaceRef, through?: string) => Promise<void>;
		flushReadCursors?: () => Promise<void>;
		setMemberRoles: (input: MemberRolesInput) => Promise<void>;
		createRole: (input: CreateRoleInput) => Promise<RoleView>;
		updateRole: (input: UpdateRoleInput) => Promise<RoleView>;
		deleteRole: (input: { community: Did; role: string }) => Promise<void>;
		putRoleBadgeImage: (input: {
			community: Did;
			role: string;
			file: File;
		}) => Promise<RoleView>;
		kickMember: (input: MemberModerationInput) => Promise<void>;
		banMember: (input: BanInput) => Promise<void>;
		setHidden: (input: {
			channel: SpaceRef;
			rkey: string;
			hidden: boolean;
		}) => Promise<MessageView>;
		typing: (channel: SpaceRef) => void;
		listNotifications: (params?: {
			limit?: number;
			cursor?: string;
		}) => Promise<Page<NotificationView>>;
		updateSeen: (input: { seenAt: Datetime }) => Promise<void>;
		clearNotifications: (input: { clearedAt: Datetime }) => Promise<void>;
		updateSeenForMessage: (input: {
			channel: SpaceRef;
			message: RecordRef;
		}) => Promise<void>;
		registerPush: (input: PushRegistration) => Promise<void>;
		unregisterPush: (input: PushUnregistration) => Promise<void>;
		subscribe: (listener: (event: LiveEvent) => void) => () => void;
		uploadBlob: (
			file: File,
			options?: UploadOptions,
		) => Promise<AttachmentView>;
		uploadLimit: () => number;
		putProfile: (input: ProfileRecordInput) => Promise<ProfileView>;
		loadProfileSetup: () => Promise<ProfileSetup>;
		setStatus: (input: StatusInput) => Promise<Presence>;
		setVoice: (voice: VoiceState | undefined) => Promise<Presence>;
		moderateVoice: (input: VoiceModerationInput) => Promise<void>;
		listGifs: (query?: string) => Promise<GifView[]>;
		listGifCategories: () => Promise<GifCategoryView[]>;
		gifFavorites: () => GifView[];
		setGifFavorite: (gif: GifView, favorite: boolean) => void;
		forwardMessage: (input: ForwardInput) => Promise<MessageView>;
		setSuppressedEmbeds: (input: EmbedSuppressionInput) => Promise<MessageView>;
		setModeratedEmbeds: (input: EmbedSuppressionInput) => Promise<MessageView>;
		getBlueskyPost: (url: string) => Promise<BlueskyPostView | undefined>;
		getProfile: (actor: Did) => Promise<ProfileView>;
		simulation: () => Simulation;
		setSimulation: (next: Partial<Simulation>) => void;
		preferences: PreferenceStore;
		labeler?: LabelerTransport;
		supporterLink?: SupporterLinkTransport;
		detectActivitySource?: (did: Did) => Promise<ActivityProvider | null>;
	};
