import type { JSX } from "solid-js";
import { useNameColor } from "../../utils/name-color";
import type { TimeInput } from "../../utils/time";
import type { PreviewSpoilerPart } from "../RichText/context";
import type { RoleIdentity } from "../Roles/RoleBadge";
import type { MessageEditing } from "./MessageEditor";

export type MessageAuthor = {
	name: string;
	seed?: string;
	avatarSrc?: string;
	color?: string;
	nameColor?: string;
	role?: RoleIdentity;
	owner?: boolean;
};

export const useAuthorNameColor = (author: () => MessageAuthor | undefined) => {
	return useNameColor(() => ({
		userColor: author()?.nameColor,
		roleColor: author()?.role?.color,
		context: "chat",
	}));
};

export type MessageReplyEmoji = { name: string; src: string; alt?: string };

export type MessageReply = {
	author?: MessageAuthor;
	text?: JSX.Element;
	parts?: (string | MessageReplyEmoji | PreviewSpoilerPart)[];
	unavailable?: boolean;
	hidden?: boolean;
	blocked?: boolean;
	onClick?: () => void;
};

export type MessageHighlight = "mention" | "replying" | "jumped" | "menu";

export type MessageState = "sent" | "pending" | "failed";

export type MessagePlatform = "desktop" | "mobile";

export type MessageRowProps = Omit<
	JSX.HTMLAttributes<HTMLElement>,
	"children" | "ref"
> & {
	ref?: (element: HTMLElement) => void;
	author: MessageAuthor;
	badge?: JSX.Element;
	via?: string;
	timestamp: TimeInput;
	now?: TimeInput;
	locale?: string;
	continuation?: boolean;
	anonymous?: boolean;
	showTime?: boolean;
	edited?: boolean;
	reply?: MessageReply;
	children?: JSX.Element;
	attachments?: JSX.Element;
	reactions?: JSX.Element;
	thread?: JSX.Element;
	toolbar?: JSX.Element;
	toolbarOpen?: boolean;
	highlight?: MessageHighlight;
	editing?: MessageEditing;
	state?: MessageState;
	failedReason?: string;
	platform?: MessagePlatform;
	onFailedPress?: () => void;
	onRetry?: () => void;
	onDelete?: () => void;
	onAuthorClick?: (event: MouseEvent) => void;
	onAuthorMenu?: (event: Event) => void;
	wrapAuthor?: (trigger: JSX.Element, wrapperClass: string) => JSX.Element;
};

export const JUMP_HIGHLIGHT_MS = 1500;
export const JUMP_FADE_MS = 600;

export const REPLY_HIDDEN_TEXT = "This message has been hidden";
export const REPLY_BLOCKED_TEXT = "Replying to someone you blocked.";
