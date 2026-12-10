import type { LinkEmbed, ProfileView } from "@colibri-social/sdk";
import type { RichTextCustomEmoji } from "@colibri-social/ui";
import type { SplitAttachments } from "../../../data/adapters/attachments";
import type { WebtileUri } from "./link-targets";
import type { InviteLink } from "./MessageAttachments";
import type { ReplyPartEmoji } from "./reply-parts";

export type ForwardLinks = {
	embeds: LinkEmbed[];
	blueskyLinks: string[];
	inviteLinks: InviteLink[];
	packLinks: string[];
	webtileLinks: WebtileUri[];
};

export const reuseInviteLinks = (
	links: InviteLink[],
	previous?: InviteLink[],
) => {
	const reused = links.map((link) => {
		return (
			previous?.find(
				(known) => known.url === link.url && known.code === link.code,
			) ?? link
		);
	});

	const unchanged =
		previous?.length === reused.length &&
		reused.every((link, index) => link === previous[index]);

	return unchanged && previous ? previous : reused;
};

export const EMPTY_SPLIT: SplitAttachments = {
	media: [],
	audio: [],
	files: [],
};

export const HIDE_CONFIRM_COPY = {
	title: "Hide message?",
	description:
		"Members won't see this message anymore. You and other moderators can still see and unhide it. Hold Shift while hiding to skip this confirmation.",
	confirm: "Hide message",
} as const;

export const DELETE_CONFIRM_COPY = {
	title: "Delete message?",
	description:
		"This permanently deletes the message. Hold Shift while deleting to skip this confirmation.",
	confirm: "Delete message",
} as const;

export const isWebLink = (href: string) => {
	return /^https?:\/\//i.test(href);
};

export const unknownProfile = (did: string): ProfileView => {
	return {
		did,
		handle: "unknown.invalid",
		displayName: "Unknown user",
		isBot: false,
		syncBluesky: false,
	} as unknown as ProfileView;
};

export const replyEmoji = (
	emoji: RichTextCustomEmoji | undefined,
): ReplyPartEmoji | undefined => {
	return emoji
		? { name: emoji.name, src: emoji.src, alt: emoji.alt }
		: undefined;
};
