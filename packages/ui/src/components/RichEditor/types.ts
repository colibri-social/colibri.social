import type { ColibriRichTextFacet, TimestampStyle } from "@colibri-social/lib";
import type { Presence } from "../Avatar/Avatar";
import type { RoleIdentity } from "../Roles/RoleBadge";

export type RichText = {
	text: string;
	facets: Array<ColibriRichTextFacet>;
	suppressedEmbeds?: string[];
};

export type MemberSuggestion = {
	did: string;
	name: string;
	handle?: string;
	avatarSrc?: string;
	presence?: Presence;
	color?: string;
	role?: RoleIdentity;
	owner?: boolean;
	bot?: boolean;
};

export type BridgedSuggestion = {
	remoteId: string;
	registration: string;
	platform: string;
	platformName?: string;
	name: string;
	avatarSrc?: string;
};

export type RoleSuggestion = {
	id: string;
	name: string;
	color?: string;
};

export type ChannelKind = "text" | "voice" | "thread";

export type ChannelSuggestion = {
	id: string;
	name: string;
	kind?: ChannelKind;
	categoryLabel?: string;
	parentName?: string;
	uri?: string;
	spaceUri?: string;
};

export type ChannelChip = {
	label: string;
	spaceName?: string;
	spaceAvatarSrc?: string;
	category?: string;
};

export type LinkChipKind =
	| "channel"
	| "thread"
	| "message"
	| "pack"
	| "webtile";

export type LinkMatch = {
	kind: LinkChipKind;
	uri: string;
	channelId?: string;
	chip?: ChannelChip;
	resolve?: () => Promise<ChannelChip | undefined>;
};

export type CustomEmojiSuggestion = {
	id: string;
	name: string;
	src: string;
	source?: string;
	cid?: string;
	alt?: string;
	fallback?: string;
};

export type EmojiUsageEntry = { count: number; lastUsed: number };

export type HighlightSpan = { start: number; end: number; tag: string };

export type CodeHighlighter = (
	lang: string | undefined,
	code: string,
) => HighlightSpan[] | Promise<HighlightSpan[] | null> | null;

export type TimeAttrs = {
	label: string;
	type: "time";
	datetime: string;
	style: TimestampStyle;
};

export type RichEditorSources = {
	searchMembers?: (query: string, limit: number) => MemberSuggestion[];
	searchBridged?: (query: string, limit: number) => BridgedSuggestion[];
	roles?: () => RoleSuggestion[];
	channels?: () => ChannelSuggestion[];
	resolveMember?: (did: string) => MemberSuggestion | undefined;
	resolveProfile?: (did: string) => Promise<MemberSuggestion | undefined>;
	resolveRole?: (id: string) => RoleSuggestion | undefined;
	resolveChannel?: (id: string) => ChannelChip | undefined;
	resolveThreadLink?: (uri: string) => ChannelChip | undefined;
	matchLink?: (text: string) => LinkMatch | null;
	emojiUsage?: () => Record<string, EmojiUsageEntry>;
	searchCustomEmoji?: (query: string, limit: number) => CustomEmojiSuggestion[];
	customEmojiByName?: (name: string) => CustomEmojiSuggestion | undefined;
	resolveCustomEmoji?: (feature: {
		uri: string;
		cid?: string;
	}) => CustomEmojiSuggestion | undefined;
	onEmojiPick?: (emoji: string) => void;
	highlightCode?: CodeHighlighter;
	timeShortcut?: boolean;
};
