import type { LinkEmbed } from "@colibri-social/sdk";
import { createMemo } from "solid-js";
import {
	embedSuppression,
	gifOfEmbed,
	inlineMediaOf,
	isEmbedSuppressed,
	type SplitAttachments,
	splitAttachments,
	visibleEmbeds,
} from "../../../data/adapters/attachments";
import { parseBlueskyPostUrl } from "../../../data/adapters/bluesky-post";
import {
	linkUris,
	spoileredLinkUris,
	toTextValue,
} from "../../../data/adapters/facets";
import {
	type ForwardDisplay,
	toForwardDisplay,
} from "../../../data/adapters/forward";
import { isExperimentOn, WEBTILES_EXPERIMENT } from "../../../data/experiments";
import { routeFromLink } from "../../../native/deep-links";
import { inviteOf } from "./invite-embed";
import { type WebtileUri, webtileLinkOf } from "./link-targets";
import {
	hasAttachmentContent,
	type InviteLink,
	keepSplitIdentity,
} from "./MessageAttachments";
import { type ForwardLinks, reuseInviteLinks } from "./message-item-helpers";
import type { MessageItemState } from "./message-item-state";
import { packLinkOf } from "./pack-embed";

export type MessageLinks = ReturnType<typeof createMessageLinks>;

export const createMessageLinks = (state: MessageItemState) => {
	const { chat, blueskyHost, message, view, data } = state;

	const split = createMemo<SplitAttachments>((previous) =>
		keepSplitIdentity(
			previous,
			splitAttachments(
				view()?.attachments ?? message().attachments,
				view() ? undefined : message().uploadProgress,
			),
		),
	);

	const suppression = createMemo(() => embedSuppression(view()));

	const embedsOn = () => {
		return chat.linkEmbedsEnabled?.() !== false;
	};

	const webtilesOn = () => {
		return isExperimentOn(data.preferences, WEBTILES_EXPERIMENT);
	};

	const spoileredLinks = createMemo(() => spoileredLinkUris(message().facets));

	const unspoileredEmbeds = () => {
		return (view()?.embeds ?? []).filter(
			(embed) => !spoileredLinks().has(embed.uri),
		);
	};

	const inviteLinks = createMemo<InviteLink[]>((previous) => {
		const links: InviteLink[] = [];

		for (const url of linkUris(message().facets)) {
			if (spoileredLinks().has(url)) continue;

			const invite = inviteOf(url);

			if (!invite || links.some((link) => link.code === invite.code)) continue;

			links.push({ url, ...invite });
		}

		return reuseInviteLinks(links, previous);
	});

	const packLinks = createMemo(() => {
		const links: { url: string; share: string }[] = [];

		for (const url of linkUris(message().facets)) {
			if (spoileredLinks().has(url)) continue;

			const share = packLinkOf(url);

			if (share && !links.some((link) => link.share === share)) {
				links.push({ url, share });
			}
		}

		return links;
	});

	const webtileLinks = createMemo(() => {
		const links: { url: string; uri: WebtileUri }[] = [];

		if (!webtilesOn()) return links;

		for (const url of linkUris(message().facets)) {
			if (spoileredLinks().has(url)) continue;

			const uri = webtileLinkOf(url);

			if (uri) links.push({ url, uri });
		}

		return links;
	});

	const webtileUris = createMemo(() => [
		...new Set(webtileLinks().map((link) => link.uri)),
	]);

	const mediaAllowed = () => {
		if (view()?.author.bridge) return true;

		return chat.authorCanAttach?.(message().author) !== false;
	};

	const showsAsMedia = (embed: LinkEmbed) => {
		return !!inlineMediaOf(embed) || !!gifOfEmbed(embed);
	};

	const cardUrls = createMemo(
		() =>
			new Set([
				...inviteLinks().map((link) => link.url),
				...packLinks().map((link) => link.url),
				...webtileLinks().map((link) => link.url),
			]),
	);

	const embeds = createMemo(() =>
		embedsOn()
			? visibleEmbeds(unspoileredEmbeds(), suppression()).filter(
					(embed) =>
						!cardUrls().has(embed.uri) &&
						!routeFromLink(embed.uri) &&
						(mediaAllowed() || !showsAsMedia(embed)),
				)
			: [],
	);

	const blueskyLinks = createMemo(() => {
		if (!chat.loadBlueskyPost || !embedsOn()) return [];

		const covered = new Set<string>(
			unspoileredEmbeds().map((embed) => embed.uri),
		);

		return linkUris(message().facets).filter(
			(uri) =>
				!covered.has(uri) &&
				!!parseBlueskyPostUrl(uri, blueskyHost()) &&
				!isEmbedSuppressed(suppression(), uri),
		);
	});

	const embedUris = createMemo(() => {
		const uris: string[] = [];

		const add = (uri: string) => {
			if (!uris.includes(uri)) uris.push(uri);
		};

		for (const embed of unspoileredEmbeds()) add(embed.uri);

		for (const uri of linkUris(message().facets)) {
			if (parseBlueskyPostUrl(uri, blueskyHost())) add(uri);
		}

		for (const uri of [...suppression().author, ...suppression().moderator]) {
			if (!spoileredLinks().has(uri)) add(uri);
		}

		return uris;
	});

	const loneLinkEmbed = createMemo(() => {
		if (view()?.forward) return undefined;

		const links = linkUris(message().facets);

		if (links.length !== 1 || message().text.trim() !== links[0]) {
			return undefined;
		}

		return embeds().find((entry) => entry.uri === links[0]);
	});

	const loneMediaEmbed = createMemo(() => {
		const embed = loneLinkEmbed();

		return embed && inlineMediaOf(embed) ? embed : undefined;
	});

	const loneMediaLink = () => {
		return !!loneMediaEmbed();
	};

	const attachmentContent = () => {
		return hasAttachmentContent(
			split(),
			embeds(),
			blueskyLinks(),
			inviteLinks(),
			packLinks().map((link) => link.share),
			webtileUris(),
		);
	};

	const forward = createMemo(() => {
		const value = view()?.forward;

		if (!value) return undefined;

		return {
			view: value,
			display: toForwardDisplay(value, {
				currentCommunity: chat.community().did,
				channelBySpace: (space) => {
					for (const channel of chat.channels().values()) {
						if (channel.space === space) return channel;
					}

					return undefined;
				},
				threadNameBySpace: chat.threadName,
				threadChannelBySpace: chat.threadChannel,
				communities: chat.communities?.() ?? new Map(),
			}),
			text: toTextValue(value.text, value.facets),
			media: splitAttachments(value.attachments).media,
		};
	});

	const forwardLinks = createMemo((previous?: ForwardLinks): ForwardLinks => {
		const value = view()?.forward;
		const found: InviteLink[] = [];
		const packLinks: string[] = [];
		const webtileLinks: WebtileUri[] = [];
		const cards = new Set<string>();

		if (!value) {
			return {
				embeds: [],
				blueskyLinks: [],
				inviteLinks: found,
				packLinks,
				webtileLinks,
			};
		}

		const spoilered = spoileredLinkUris(value.facets);
		const links = linkUris(value.facets).filter((uri) => !spoilered.has(uri));

		for (const url of links) {
			const invite = inviteOf(url);
			const share = packLinkOf(url);
			const webtileUri = webtilesOn() ? webtileLinkOf(url) : undefined;

			if (invite || share || webtileUri) cards.add(url);

			if (invite && !found.some((link) => link.code === invite.code)) {
				found.push({ url, ...invite });
			}

			if (share && !packLinks.includes(share)) packLinks.push(share);

			if (webtileUri && !webtileLinks.includes(webtileUri)) {
				webtileLinks.push(webtileUri);
			}
		}

		const inviteLinks = reuseInviteLinks(found, previous?.inviteLinks);

		if (!embedsOn()) {
			return {
				embeds: [],
				blueskyLinks: [],
				inviteLinks,
				packLinks,
				webtileLinks,
			};
		}

		const resolved = value.embeds ?? [];
		const covered = new Set<string>(resolved.map((embed) => embed.uri));

		const embeds = resolved.filter(
			(embed) =>
				!spoilered.has(embed.uri) &&
				!cards.has(embed.uri) &&
				!routeFromLink(embed.uri),
		);

		const blueskyLinks = chat.loadBlueskyPost
			? links.filter(
					(uri) =>
						!covered.has(uri) && !!parseBlueskyPostUrl(uri, blueskyHost()),
				)
			: [];

		return { embeds, blueskyLinks, inviteLinks, packLinks, webtileLinks };
	});

	const forwardHasLinks = () => {
		const links = forwardLinks();

		return (
			links.embeds.length > 0 ||
			links.blueskyLinks.length > 0 ||
			links.inviteLinks.length > 0 ||
			links.packLinks.length > 0 ||
			links.webtileLinks.length > 0
		);
	};

	const forwardSource = (display: ForwardDisplay) => {
		const source = display.source;
		const target = display.target;
		const open = chat.onOpenForwardSource;

		if (!source || !target || !open) return source;

		return { ...source, onOpen: () => open(target) };
	};

	const showAttachments = createMemo(
		() => !state.hidden() && !state.blocked() && !!attachmentContent(),
	);

	return {
		split,
		suppression,
		embedsOn,
		inviteLinks,
		packLinks,
		webtileUris,
		embeds,
		blueskyLinks,
		embedUris,
		loneLinkEmbed,
		loneMediaLink,
		attachmentContent,
		forward,
		forwardLinks,
		forwardHasLinks,
		forwardSource,
		showAttachments,
	};
};
