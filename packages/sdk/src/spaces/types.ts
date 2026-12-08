import type {
	BridgeLink,
	CommunityView,
	CustomEmojiPolicy,
	Did,
	HandleChipPolicy,
	InvitationView,
	MemberView,
	PermissionOverride,
	SpaceRef,
} from "../types.js";

/**
 * One page of a list. Pass `cursor` back in `Paging` to get the next
 * page. A missing `cursor` means this is the last page.
 */
export type Page<T> = { items: T[]; cursor?: string };

/**
 * Paging options for list calls. Leave both out for the first page.
 */
export type Paging = { limit?: number; cursor?: string };

export type CommunityTarget = { community: Did };

/**
 * Input for `communities.create`. The AppView also creates an owner role
 * and a starter layout of two categories with one text and one voice
 * channel.
 */
export type CreateCommunityInput = {
	name: string;
	description?: string;
	/**
	 * Turns joining into an application that a moderator approves. Defaults
	 * to `false`.
	 */
	requiresApprovalToJoin?: boolean;
};

/**
 * Input for `communities.update`. Fields you leave out keep their current
 * value.
 */
export type UpdateCommunityInput = {
	community: Did;
	name?: string;
	description?: string;
	requiresApprovalToJoin?: boolean;
	/**
	 * Shows link previews in channels that don't set their own preference.
	 */
	linkEmbeds?: boolean;
	/**
	 * Shows only role colors in chat. Members without a colored role get the
	 * default name color.
	 */
	overrideUserNameColors?: boolean;
	hideOwnerBadge?: boolean;
	/**
	 * Which custom emoji render in the Space: from anywhere, only the Space's
	 * own, or none. Blocked emoji show their fallback text.
	 */
	customEmoji?: CustomEmojiPolicy;
	/**
	 * Which handle the Space header shows under the banner: the owner's, the
	 * hosting account's, or none.
	 */
	handleChip?: HandleChipPolicy;
};

export type CommunityImageKind = "picture" | "banner";

export type CommunityImageTarget = {
	community: Did;
	kind: CommunityImageKind;
};

/**
 * Input for `communities.putImage`.
 */
export type PutCommunityImageInput = CommunityImageTarget & {
	file: Blob;
	/**
	 * Called with the upload progress, from 0 to 1.
	 */
	onProgress?: (fraction: number) => void;
};

/**
 * Input for `channels.create`.
 */
export type CreateChannelInput = {
	community: Did;
	/**
	 * The channel's space type, such as a text or voice channel.
	 */
	type: string;
	name: string;
	/**
	 * The record key of the category to list the channel under. Without one,
	 * the channel sits outside any category.
	 */
	category?: string;
	description?: string;
	permissionOverrides?: PermissionOverride[];
};

/**
 * Input for `channels.update`. Fields you leave out keep their current
 * value.
 */
export type UpdateChannelInput = {
	channel: SpaceRef;
	name?: string;
	description?: string;
	category?: string;
	/**
	 * Moves the channel out of its category, to the end of the channels
	 * outside any category. Can't be combined with `category`.
	 */
	removeCategory?: boolean;
	linkEmbeds?: boolean;
	/**
	 * Clears the channel's link preview setting so the Space default applies.
	 * Ignored when `linkEmbeds` is also set.
	 */
	removeLinkEmbeds?: boolean;
	/**
	 * Replaces the whole list of overrides.
	 */
	permissionOverrides?: PermissionOverride[];
};

/**
 * Input for `channels.reorder`. `channels` is the complete new order, by
 * channel space key. Leave `category` out to reorder the channels outside
 * any category.
 */
export type ReorderChannelsInput = {
	community: Did;
	category?: string;
	channels: string[];
};

export type CategoryOverrides = {
	permissionOverrides?: PermissionOverride[];
};

export type CategoryTarget = { community: Did; category: string };

export type CreateCategoryInput = CommunityTarget & {
	name: string;
} & CategoryOverrides;

export type UpdateCategoryInput = CategoryTarget & {
	name?: string;
} & CategoryOverrides;

export type ReorderCategoriesInput = {
	community: Did;
	categories: string[];
};

export type RoleIconBadgeInput = { icon: string; color?: string };

/**
 * An emoji badge for a role: a Unicode emoji, or a custom emoji by its
 * record URI.
 */
export type RoleEmojiBadgeInput = {
	emoji?: string;
	customEmoji?: { uri: string; cid?: string };
};

/**
 * Input for `roles.create`. A role can carry `badge` or `emojiBadge`,
 * not both. Set an image badge with `roles.putBadgeImage`.
 */
export type CreateRoleInput = {
	community: Did;
	name: string;
	permissions: string[];
	/**
	 * Hex color as `#rrggbb`.
	 */
	color?: string;
	badge?: RoleIconBadgeInput;
	emojiBadge?: RoleEmojiBadgeInput;
	/**
	 * Place in the role hierarchy. Higher outranks lower.
	 */
	position?: number;
	/**
	 * Lists the role's members in their own group in the member list.
	 */
	hoisted?: boolean;
	/**
	 * Lets `@role` mentions notify the role's members.
	 */
	mentionable?: boolean;
};

/**
 * Input for `roles.update`. Fields you leave out keep their current value.
 */
export type UpdateRoleInput = {
	community: Did;
	role: string;
	name?: string;
	color?: string;
	badge?: RoleIconBadgeInput;
	emojiBadge?: RoleEmojiBadgeInput;
	/**
	 * Removes the role's badge of any kind. Ignored when `badge` or
	 * `emojiBadge` is also set.
	 */
	removeBadge?: boolean;
	permissions?: string[];
	position?: number;
	hoisted?: boolean;
	mentionable?: boolean;
};

export type RoleTarget = { community: Did; role: string };

export type RoleBadgeImageInput = RoleTarget & { file: Blob };

/**
 * Input for `members.setRoles`. `roles` is the member's complete new set
 * of role keys.
 */
export type MemberRolesInput = {
	community: Did;
	subject: Did;
	roles: string[];
};

/**
 * Input for kicks and bans. The `reason` is stored with the moderation
 * action.
 */
export type MemberModerationInput = {
	community: Did;
	subject: Did;
	reason?: string;
};

export type HideMessagesWindow = "lastHour" | "lastDay" | "lastWeek" | "all";

export type BanInput = MemberModerationInput & {
	hideMessages?: HideMessagesWindow;
};

export type AccessSubjectInput = { community: Did; subject: Did };

export type UnbanInput = AccessSubjectInput & { reason?: string };

/**
 * Input for `access.applications`.
 */
export type ListApplicationsInput = {
	community: Did;
	/**
	 * Includes applications a moderator dismissed from the queue.
	 */
	includeDismissed?: boolean;
};

/**
 * Input for `access.invite`. Leave `maxUses` and `expiresAt` out
 * for an invitation that never runs out.
 */
export type CreateInvitationInput = {
	community: Did;
	maxUses?: number;
	/**
	 * An ISO 8601 date and time.
	 */
	expiresAt?: string;
	/**
	 * Lets people who use the invitation skip the approval queue. Needs the
	 * `approval.manage` permission.
	 */
	skipApproval?: boolean;
};

export type InvitationTarget = { community: Did; code: string };

/**
 * What an invitation leads to, readable before joining.
 */
export type InvitationPreview = {
	invitation: InvitationView;
	community: CommunityView;
};

export type JoinStatus = "joined" | "pending";

/**
 * The result of a join. `pending` means the Space reviews new members and
 * the application waits for a moderator. `member` is set once joined.
 */
export type JoinResult = { status: JoinStatus; member?: MemberView };

/**
 * The message a thread hangs under, by its author and record key.
 */
export type ThreadAnchor = { space: SpaceRef; did: Did; rkey: string };

/**
 * Input for `threads.create`. Without an `anchor`, the thread has no
 * marker in the channel and shows only in the thread list.
 */
export type CreateThreadInput = {
	community: Did;
	channel: SpaceRef;
	name: string;
	anchor?: ThreadAnchor;
};

/**
 * Input for `threads.update`. Fields you leave out keep their current
 * value.
 */
export type UpdateThreadInput = {
	thread: SpaceRef;
	name?: string;
	/**
	 * Roles that can read the thread. Empty means everyone who can read the
	 * channel.
	 */
	visibleToRoles?: string[];
	/**
	 * Members who can read the thread on top of `visibleToRoles`.
	 */
	visibleToMembers?: Did[];
	/**
	 * Closes the thread when `true` and reopens it when `false`.
	 */
	closed?: boolean;
	/**
	 * Locks the thread when `true` and unlocks it when `false`.
	 */
	locked?: boolean;
};

export type ThreadTarget = { thread: SpaceRef };

/**
 * Input for `threads.follow`. `follow: false` unfollows.
 */
export type FollowThreadInput = ThreadTarget & { follow: boolean };

/**
 * Input for `threads.repoint`. Who can read the thread follows the new
 * channel. Without an `anchor`, the thread keeps its current one.
 */
export type RepointInput = {
	thread: SpaceRef;
	channel: SpaceRef;
	anchor?: ThreadAnchor;
};

/**
 * A message to move, by its author, collection and record key.
 */
export type MoveSubject = {
	did: Did;
	collection: string;
	rkey: string;
};

/**
 * Input for `threads.moveMessages`. `source` and `destination` are each a
 * channel or a thread in the same Space. Moves at most 50 messages per
 * call. The `reason` is stored with every moved message.
 */
export type MoveMessagesInput = {
	source: SpaceRef;
	destination: SpaceRef;
	subjects: MoveSubject[];
	reason?: string;
};

/**
 * The ID of the move and how many messages it moved.
 */
export type MoveMessagesResult = { batch: string; count: number };

/**
 * A bridge in a Space, by the record key of its registration.
 */
export type BridgeTarget = { community: Did; registration: string };

/**
 * Input for `bridges.update`. Fields you leave out keep their current
 * value.
 */
export type UpdateBridgeInput = BridgeTarget & {
	/**
	 * The complete set of linked channels, replacing the current one.
	 */
	links?: BridgeLink[];
	/**
	 * The complete set of open channels, replacing the current one. The bridge
	 * can read and post in them without a room on the other platform.
	 */
	channels?: SpaceRef[];
	/**
	 * Lets the bridge post. `false` pauses it.
	 */
	enabled?: boolean;
	/**
	 * Carries moderation across the bridge.
	 */
	mirrorModeration?: boolean;
};

export type RedeemBridgePairingInput = { community: Did; code: string };

export type InstallBridgeInput = { community: Did; bridge: string };
