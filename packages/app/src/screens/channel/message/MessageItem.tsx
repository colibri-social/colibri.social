import {
	ConfirmDialog,
	CustomEmojiImage,
	copyMessageToClipboard,
	copyText,
	DEFAULT_QUICK_REACTIONS,
	Emoji,
	type EmojiPick,
	EmojiPickerPopover,
	ForwardedMessage,
	formatMessageTime,
	HiddenMessage,
	MessageActionsDrawer,
	MessageContextMenu,
	MessageGestures,
	type MessageHighlight,
	type MessageListEntry,
	type MessageMenuImage,
	MessageMenuItems,
	type MessageMenuLink,
	type MessageReply,
	MessageRow,
	MessageSelectFrame,
	MessageToolbar,
	MovedFromLine,
	ReactionBar,
	ReactionsViewer,
	type RichText,
	type RichTextCustomEmoji,
	RichTextProvider,
	RichTextRenderer,
	recordExplorerHref,
	SwipeToReply,
	ThreadCard,
	toast,
	useRichText,
	useShiftHeld,
} from "@colibri-social/ui";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	Match,
	onCleanup,
	Show,
	Switch,
	untrack,
} from "solid-js";
import {
	embedSuppression,
	gifOfAttachments,
	gifOfEmbed,
	inlineMediaOf,
	isEmbedSuppressed,
	type SplitAttachments,
	splitAttachments,
	visibleEmbeds,
} from "../../../data/adapters/attachments";
import {
	type AuthorDirectory,
	toMessageAuthor,
	viaLabel,
} from "../../../data/adapters/authors";
import { parseBlueskyPostUrl } from "../../../data/adapters/bluesky-post";
import {
	linkUris,
	mentionsDid,
	mentionsRole,
	sameTextValue,
	spoileredLinkUris,
	toTextValue,
} from "../../../data/adapters/facets";
import {
	type ForwardDisplay,
	toForwardDisplay,
} from "../../../data/adapters/forward";
import {
	customReactionResolver,
	type ReactionEmoji,
	reactionFor,
	reactionShortcode,
	toReactionGroups,
	toReactions,
} from "../../../data/adapters/reactions";
import { formatAge } from "../../../data/adapters/time";
import {
	blueskyClientOf,
	blueskyUrlRewriter,
} from "../../../data/bluesky-client";
import { useData } from "../../../data/store";
import type { LinkEmbed, ProfileView } from "../../../data/types";
import { routeFromLink } from "../../../native/deep-links";
import { openExternalUrl } from "../../../native/open-external";
import { handlerWhen } from "../../../screen/handler-when";
import { PrimaryBadge } from "../../profile/user-badges";
import { threadPreview } from "../../threads/thread-preview";
import { mediaSession } from "../composer/media/session";
import { whenOverlaysClosed } from "../forward/overlay-wait";
import { type EmbedEditor, useChat } from "./chat-context";
import {
	copyImage,
	downloadImage,
	type ImageTarget,
	imageTargetOf,
} from "./image-actions";
import { inviteOf } from "./invite-embed";
import { LinkPreviewsDialog } from "./link-previews";
import {
	hasAttachmentContent,
	type InviteLink,
	keepSplitIdentity,
	MediaWithLightbox,
	MessageAttachments,
} from "./MessageAttachments";
import { packLinkOf } from "./pack-embed";
import { type ReplyPartEmoji, replyParts } from "./reply-parts";
import {
	type ChatMessage,
	editValueOf,
	isDeletedParent,
	isHiddenMessage,
	isVisibleParent,
} from "./types";

type ForwardLinks = {
	embeds: LinkEmbed[];
	blueskyLinks: string[];
	inviteLinks: InviteLink[];
	packLinks: string[];
};

const reuseInviteLinks = (links: InviteLink[], previous?: InviteLink[]) => {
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

const EMPTY_SPLIT: SplitAttachments = { media: [], audio: [], files: [] };

const HIDE_CONFIRM_COPY = {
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

const isWebLink = (href: string) => {
	return /^https?:\/\//i.test(href);
};

const unknownProfile = (did: string): ProfileView => {
	return {
		did,
		handle: "unknown.invalid",
		displayName: "Unknown user",
		isBot: false,
		syncBluesky: false,
	} as unknown as ProfileView;
};

const replyEmoji = (
	emoji: RichTextCustomEmoji | undefined,
): ReplyPartEmoji | undefined => {
	return emoji
		? { name: emoji.name, src: emoji.src, alt: emoji.alt }
		: undefined;
};

export type MessageItemProps = {
	entry: Accessor<MessageListEntry<ChatMessage>>;
	highlight?: MessageHighlight;
};

export const MessageItem = (props: MessageItemProps) => {
	const chat = useChat();
	const data = useData();

	const blueskyHost = () => {
		return blueskyClientOf(data.preferences).base;
	};

	const message = () => {
		return props.entry().message;
	};

	const view = () => {
		return message().view;
	};

	const sent = () => {
		return message().state === "sent";
	};

	const legacy = () => {
		return !!view()?.legacy;
	};

	const anchor = () => {
		return !!message().anchor;
	};

	const own = () => {
		return message().author === chat.viewer();
	};

	const hideOwnerBadge = createMemo(
		() => chat.community().hideOwnerBadge ?? false,
	);

	const directory = createMemo<AuthorDirectory>(() => ({
		members: chat.members(),
		roles: chat.roles(),
		hideOwnerBadge: hideOwnerBadge(),
	}));

	const profile = createMemo(
		() =>
			view()?.author ??
			chat.members().get(message().author)?.actor ??
			unknownProfile(message().author),
	);

	const author = createMemo(() => toMessageAuthor(profile(), directory()));

	const bridged = () => {
		return !!profile().bridge;
	};

	const text = createMemo(
		() => toTextValue(message().text, message().facets),
		undefined,
		{ equals: sameTextValue },
	);

	const [localShown, setLocalShown] = createSignal<ReadonlySet<string>>(
		new Set(),
	);

	const blockedShown = (key: string) => {
		return chat.blockedShown?.(key) ?? localShown().has(key);
	};

	const setBlockedShown = (shown: boolean) => {
		const key = message().key;

		if (chat.onBlockedShownChange) {
			chat.onBlockedShownChange(key, shown);

			return;
		}

		setLocalShown((current) => {
			const next = new Set(current);

			if (shown) next.add(key);
			else next.delete(key);

			return next;
		});
	};

	const authorBlocked = (did: string) => {
		return did !== chat.viewer() && data.preferences.isBlocked(did);
	};

	const blocked = () => {
		return authorBlocked(message().author);
	};

	const collapsed = () => {
		return blocked() && !blockedShown(message().key);
	};

	const reply = createMemo((): MessageReply | undefined => {
		const parent = message().parent;

		if (isVisibleParent(parent)) {
			const parts = replyParts(parent.text, parent.facets, {
				byFeature: (feature) => replyEmoji(chat.customEmojiFeature?.(feature)),
				byName: (name) => replyEmoji(chat.customEmoji?.(name)),
				rewriteUrl: blueskyUrlRewriter(data.preferences),
			});

			return {
				author: toMessageAuthor(parent.author, directory()),
				text:
					parts.length === 0 && parent.attachments.length > 0
						? "Sent an attachment"
						: "",
				parts: parts.length > 0 ? parts : undefined,
				blocked: authorBlocked(parent.author.did) && !blockedShown(parent.rkey),
				onClick: () => chat.onJumpTo(parent.rkey),
			};
		}

		if (isDeletedParent(parent)) return { unavailable: true };

		return undefined;
	});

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

	const cardUrls = createMemo(
		() =>
			new Set([
				...inviteLinks().map((link) => link.url),
				...packLinks().map((link) => link.url),
			]),
	);

	const embeds = createMemo(() =>
		embedsOn()
			? visibleEmbeds(unspoileredEmbeds(), suppression()).filter(
					(embed) => !cardUrls().has(embed.uri) && !routeFromLink(embed.uri),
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
		const cards = new Set<string>();

		if (!value) {
			return {
				embeds: [],
				blueskyLinks: [],
				inviteLinks: found,
				packLinks,
			};
		}

		const spoilered = spoileredLinkUris(value.facets);
		const links = linkUris(value.facets).filter((uri) => !spoilered.has(uri));

		for (const url of links) {
			const invite = inviteOf(url);
			const share = packLinkOf(url);

			if (invite || share) cards.add(url);

			if (invite && !found.some((link) => link.code === invite.code)) {
				found.push({ url, ...invite });
			}

			if (share && !packLinks.includes(share)) packLinks.push(share);
		}

		const inviteLinks = reuseInviteLinks(found, previous?.inviteLinks);

		if (!embedsOn()) {
			return { embeds: [], blueskyLinks: [], inviteLinks, packLinks };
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

		return { embeds, blueskyLinks, inviteLinks, packLinks };
	});

	const forwardHasLinks = () => {
		const links = forwardLinks();

		return (
			links.embeds.length > 0 ||
			links.blueskyLinks.length > 0 ||
			links.inviteLinks.length > 0 ||
			links.packLinks.length > 0
		);
	};

	const forwardSource = (display: ForwardDisplay) => {
		const source = display.source;
		const target = display.target;
		const open = chat.onOpenForwardSource;

		if (!source || !target || !open) return source;

		return { ...source, onOpen: () => open(target) };
	};

	const resolveReactionEmoji = customReactionResolver(
		chat.customEmoji,
		chat.customEmojiByUri,
	);

	const reactionOf = (emoji: string): ReactionEmoji => {
		return reactionFor(view()?.reactions, emoji) ?? { emoji };
	};

	const refreshReactionEmoji = (emoji: string, src: string) => {
		const reaction = reactionOf(emoji);
		const uri = resolveReactionEmoji(reaction)?.id ?? reaction.customEmoji?.uri;

		return uri ? chat.refreshCustomEmoji?.(uri, src) : undefined;
	};

	const reactionUnavailable = (reaction: ReactionEmoji) => {
		return (
			!!reactionShortcode(reaction.emoji) &&
			!resolveReactionEmoji(reaction) &&
			!!chat.customEmojiUnavailable?.(reaction)
		);
	};

	const reactionEmojiAt = (size: number) => {
		return (emoji: string) => {
			const custom = () => {
				return resolveReactionEmoji(reactionOf(emoji));
			};

			const shortcode = reactionShortcode(emoji);

			if (!shortcode) return <Emoji emoji={emoji} size={size} />;

			return (
				<CustomEmojiImage
					src={custom()?.src}
					name={custom()?.name ?? shortcode}
					size={size}
					unavailable={reactionUnavailable(reactionOf(emoji))}
					onError={(src) => refreshReactionEmoji(emoji, src)}
				/>
			);
		};
	};

	const renderReactionEmoji = reactionEmojiAt(16);
	const renderToolbarEmoji = reactionEmojiAt(18);
	const renderQuickReactionEmoji = reactionEmojiAt(24);
	const renderTooltipReactionEmoji = reactionEmojiAt(40);

	const reactions = createMemo(() =>
		toReactions(view()?.reactions, chat.members(), resolveReactionEmoji),
	);

	const [drawerOpen, setDrawerOpen] = createSignal(false);
	const [drawerMounted, setDrawerMounted] = createSignal(false);
	const [reactorsEmoji, setReactorsEmoji] = createSignal<string>();
	const [reactorsMounted, setReactorsMounted] = createSignal(false);

	const openDrawer = () => {
		setDrawerMounted(true);
		setDrawerOpen(true);
	};

	const openReactors = (emoji: string) => {
		setReactorsMounted(true);
		setReactorsEmoji(emoji);
	};

	const openReactionEmoji = (key: string, fallback: HTMLElement) => {
		const open = chat.onCustomEmojiOpen;
		const reaction = reactionOf(key);
		const custom = resolveReactionEmoji(reaction);
		const id = reaction.customEmoji?.uri ?? custom?.id;

		if (!open || !id || !custom) return;

		setReactorsEmoji(undefined);

		void whenOverlaysClosed().then(() => {
			const chip = seenTarget?.querySelector<HTMLElement>(
				`[data-reaction="${CSS.escape(key)}"]`,
			);

			open({ id, name: custom.name, src: custom.src }, chip ?? fallback);
		});
	};

	const highlight = (): MessageHighlight | undefined => {
		if (drawerOpen()) return "menu";
		if (props.highlight) return props.highlight;
		if (own() || collapsed()) return undefined;

		const viewer = chat.viewer();
		const parent = message().parent;

		if (mentionsDid(message().facets, viewer)) return "mention";

		if (mentionsRole(message().facets, chat.viewerRoles?.() ?? [])) {
			return "mention";
		}

		if (isVisibleParent(parent) && parent.author.did === viewer) {
			return "mention";
		}

		return undefined;
	};

	const frozen = () => {
		return !!chat.locked?.() || !sent() || legacy();
	};

	const reactable = () => {
		return !frozen() && chat.canReact?.() !== false;
	};

	const quickReactions = () => {
		return reactable()
			? (chat.quickReactions?.() ?? DEFAULT_QUICK_REACTIONS)
			: [];
	};

	const writableOwn = () => {
		return own() && !anchor() && !frozen();
	};

	const react = (emoji: string, add: boolean, uri?: string) => {
		if (!reactable()) return;

		const usageKey = emoji.startsWith(":")
			? (uri ??
				reactionFor(view()?.reactions, emoji)?.customEmoji?.uri ??
				chat.customEmoji?.(emoji.slice(1, -1))?.id)
			: emoji;

		if (add && usageKey) chat.onRecordEmoji?.(usageKey);

		chat.onReact(message(), emoji, add, uri);
	};

	const reactWithPick = (pick: EmojiPick) => {
		if (pick.kind === "unicode") {
			react(pick.emoji, true);

			return;
		}

		react(`:${pick.emoji.name}:`, true, pick.emoji.id);
	};

	const toggleQuick = (emoji: string) => {
		const existing = reactions().find((reaction) => reaction.emoji === emoji);

		react(emoji, !existing?.mine);
	};

	const [heldQuick, setHeldQuick] = createSignal<string[]>();

	const quickOrder = () => {
		return heldQuick() ?? chat.quickReactions?.() ?? DEFAULT_QUICK_REACTIONS;
	};

	const toggleToolbarQuick = (emoji: string) => {
		if (!untrack(heldQuick)) setHeldQuick(untrack(quickOrder));

		toggleQuick(emoji);
	};

	const releaseQuick = () => {
		setHeldQuick(undefined);
	};

	const copy = async () => {
		const copied = await copyMessageToClipboard(
			message().text,
			message().facets as Parameters<typeof copyMessageToClipboard>[1],
		);

		if (copied) toast.success("Copied text");
		else toast.error("Couldn't copy text");
	};

	const copyMessageLinkAction = () => {
		if (!sent() || legacy()) return undefined;

		const link = chat.messageLink?.(message());

		if (!link) return undefined;

		return async () => {
			const copied = await copyText(link);

			if (copied) toast.success("Message link copied");
			else toast.error("Couldn't copy the message link");
		};
	};

	const forwardMessage = () => {
		if (chat.onForward) chat.onForward(message());
		else toast.info("Forwarding isn't available yet");
	};

	const thread = () => {
		return message().thread;
	};

	const controls = () => {
		return chat.controls();
	};

	const now = () => {
		return chat.now?.() ?? new Date();
	};

	const hidden = () => {
		const value = view();

		return value ? isHiddenMessage(value) : false;
	};

	const selection = () => {
		return chat.selection;
	};

	const selecting = () => {
		return selection()?.active() ?? false;
	};

	const selectable = () => {
		return sent() && !!message().rkey && !legacy();
	};

	const movedFrom = () => {
		const value = view();

		return value ? selection()?.movedFrom(value) : undefined;
	};

	const richText = useRichText();
	const bridgedRichText = { ...richText, plainUnresolvedMentions: true };

	const body = () => {
		return (
			<>
				<Show when={text().text.length > 0 && !loneMediaLink()}>
					<Show
						when={bridged()}
						fallback={<RichTextRenderer value={text()} platform={platform()} />}
					>
						<RichTextProvider value={bridgedRichText}>
							<RichTextRenderer value={text()} platform={platform()} />
						</RichTextProvider>
					</Show>
				</Show>
				<Show when={forward()}>
					{(value) => (
						<ForwardedMessage
							time={formatMessageTime(
								value().display.createdAt,
								now(),
								chat.locale,
							)}
							source={forwardSource(value().display)}
						>
							<Show when={value().text.text.length > 0}>
								<RichTextRenderer value={value().text} platform={platform()} />
							</Show>
							<Show when={value().media.length > 0}>
								<MediaWithLightbox
									items={value().media}
									timestamp={value().display.createdAt}
									locale={chat.locale}
								/>
							</Show>
							<Show when={forwardHasLinks()}>
								<MessageAttachments
									split={EMPTY_SPLIT}
									embeds={forwardLinks().embeds}
									blueskyLinks={forwardLinks().blueskyLinks}
									loadBlueskyPost={chat.loadBlueskyPost}
									blueskyHost={blueskyHost()}
									inviteLinks={forwardLinks().inviteLinks}
									onOpenSpace={chat.onOpenSpace}
									packLinks={forwardLinks().packLinks}
									platform={chat.platform?.()}
									timestamp={value().display.createdAt}
									locale={chat.locale}
									onExternalLink={chat.onExternalLink}
								/>
							</Show>
						</ForwardedMessage>
					)}
				</Show>
				<Show when={movedFrom()}>
					{(entry) => (
						<MovedFromLine
							name={entry().name}
							onOpen={selecting() ? undefined : entry().open}
						/>
					)}
				</Show>
			</>
		);
	};

	let seenTarget: HTMLDivElement | undefined;

	createEffect(() => {
		const rkey = message().rkey;
		const observe = chat.observeSeen;

		if (!seenTarget || !rkey || !sent() || !observe) return;
		if (!chat.isUnseen?.(rkey)) return;

		onCleanup(observe(seenTarget, rkey));
	});

	const platform = () => {
		return chat.platform?.() ?? "mobile";
	};

	const desktop = () => {
		return platform() === "desktop";
	};

	const [menuOpen, setMenuOpen] = createSignal(false);
	const [contextOpen, setContextOpen] = createSignal(false);
	const [pickerAnchor, setPickerAnchor] = createSignal<HTMLElement>();
	const session = mediaSession();

	const openThreadAction = () => {
		return thread()
			? () => {
					const value = thread();

					if (value) chat.onOpenThread(value.space);
				}
			: chat.onStartThread &&
					message().state === "sent" &&
					message().rkey &&
					!legacy()
				? () => chat.onStartThread?.(message())
				: undefined;
	};

	const selectAction = () => {
		return selection()?.canMove() && selectable()
			? () => {
					const rkey = message().rkey;

					if (rkey) selection()?.begin(rkey);
				}
			: undefined;
	};

	const shiftHeld = useShiftHeld();

	const editAction = () => {
		return writableOwn() ? () => chat.onEdit(message()) : undefined;
	};

	const deleteAction = () => {
		return writableOwn() ? () => chat.onDelete(message()) : undefined;
	};

	const [confirmingDelete, setConfirmingDelete] = createSignal(false);

	const deleteMessage = () => {
		if (chat.editingKey?.() === message().key) chat.onCancelEdit?.();

		chat.onDelete(message());
	};

	const confirmDeleteAction = () => {
		return writableOwn()
			? () => {
					if (desktop() && shiftHeld()) {
						deleteMessage();

						return;
					}

					void whenOverlaysClosed().then(() => setConfirmingDelete(true));
				}
			: undefined;
	};

	const forwardAction = () => {
		return sent() && !legacy() ? forwardMessage : undefined;
	};

	const retryAction = () => {
		return message().state === "failed"
			? () => chat.onRetry(message())
			: undefined;
	};

	const removeAction = () => {
		return sent() ? confirmDeleteAction() : () => chat.onDelete(message());
	};

	const canReply = () => {
		return sent() && !anchor() && !legacy() && chat.canPost?.() !== false;
	};

	const replyAction = () => {
		return canReply() ? () => chat.onReply(message()) : undefined;
	};

	const canModerate = () => {
		return sent() && !!chat.canModerate?.() && !anchor();
	};

	const hideAction = () => {
		return canModerate() && !hidden()
			? () => chat.onSetHidden?.(message(), true)
			: undefined;
	};

	const [confirmingHide, setConfirmingHide] = createSignal(false);

	const confirmHideAction = () => {
		return canModerate() && !hidden()
			? () => {
					if (desktop() && shiftHeld()) {
						chat.onSetHidden?.(message(), true);

						return;
					}

					void whenOverlaysClosed().then(() => setConfirmingHide(true));
				}
			: undefined;
	};

	const unhideAction = () => {
		return canModerate() && hidden()
			? () => chat.onSetHidden?.(message(), false)
			: undefined;
	};

	const [contextLink, setContextLink] = createSignal<HTMLAnchorElement>();
	const [contextImage, setContextImage] = createSignal<ImageTarget>();

	const [contextSelection, setContextSelection] = createSignal<{
		text: string;
		ranges: Range[];
	}>();

	const selectedRanges = () => {
		const current = window.getSelection();

		if (!current || current.isCollapsed) return [];

		return Array.from({ length: current.rangeCount }, (_, index) =>
			current.getRangeAt(index).cloneRange(),
		);
	};

	const sameRanges = (left: Range[], right: Range[]) => {
		return (
			left.length === right.length &&
			left.every(
				(range, index) =>
					range.startContainer === right[index].startContainer &&
					range.startOffset === right[index].startOffset &&
					range.endContainer === right[index].endContainer &&
					range.endOffset === right[index].endOffset,
			)
		);
	};

	const captureSelection = (row: Element) => {
		const ranges = selectedRanges();

		if (!ranges.some((range) => range.intersectsNode(row))) return undefined;

		const text = window.getSelection()?.toString() ?? "";

		return text.trim() ? { text, ranges } : undefined;
	};

	const undoPressSelection = (pressed: Range[]) => {
		const current = window.getSelection();

		if (!current || sameRanges(selectedRanges(), pressed)) return;

		current.removeAllRanges();

		for (const range of pressed) current.addRange(range);
	};

	const restoreSelection = () => {
		const saved = contextSelection();
		const current = window.getSelection();

		if (!saved || !current?.isCollapsed) return;

		current.removeAllRanges();

		for (const range of saved.ranges) current.addRange(range);
	};

	const copySelectionAction = () => {
		const saved = contextSelection();

		if (!saved) return undefined;

		return async () => {
			const copied = await copyText(saved.text);

			if (copied) toast.success("Copied text");
			else toast.error("Couldn't copy text");
		};
	};

	let pressedSelection:
		| { value: ReturnType<typeof captureSelection>; ranges: Range[] }
		| undefined;

	const captureSecondaryPress = (event: MouseEvent) => {
		const secondary =
			event.button === 2 || (event.button === 0 && event.ctrlKey);

		if (!secondary || !(event.currentTarget instanceof Element)) return;

		pressedSelection = {
			value: captureSelection(event.currentTarget),
			ranges: selectedRanges(),
		};
	};

	let messageRow: HTMLElement | undefined;
	let contextOffset: { x: number; y: number } | undefined;

	const rememberContextPoint = (event: MouseEvent) => {
		const rect = messageRow?.getBoundingClientRect();

		contextOffset = rect && {
			x: Math.min(rect.width, Math.max(0, event.clientX - rect.x)),
			y: Math.min(rect.height, Math.max(0, event.clientY - rect.y)),
		};
	};

	const captureContextLink = (event: MouseEvent) => {
		rememberContextPoint(event);

		if (pressedSelection) {
			undoPressSelection(pressedSelection.ranges);
			setContextSelection(pressedSelection.value);
		} else if (event.currentTarget instanceof Element) {
			setContextSelection(captureSelection(event.currentTarget));
		}

		pressedSelection = undefined;

		const target = event.target;

		const anchorElement =
			target instanceof Element
				? target.closest<HTMLAnchorElement>("a[href]")
				: null;

		setContextLink(anchorElement ?? undefined);
		setContextImage(imageTargetOf(target instanceof Element ? target : null));
	};

	const capturePressedImage = (event: PointerEvent) => {
		if (event.pointerType === "mouse") return;

		rememberContextPoint(event);

		const target = event.target;

		setContextImage(imageTargetOf(target instanceof Element ? target : null));
	};

	const attachRow = (element: HTMLDivElement) => {
		seenTarget = element;
		element.addEventListener("mousedown", captureSecondaryPress, true);
		element.addEventListener("contextmenu", captureContextLink, true);

		element.addEventListener("pointerdown", capturePressedImage, {
			capture: true,
			passive: true,
		});
	};

	const imageActions = (): MessageMenuImage | undefined => {
		const target = contextImage();

		if (!target) return undefined;

		return {
			onCopy: () => void copyImage(target),
			onDownload: () => void downloadImage(target),
		};
	};

	const openLink = (anchorElement: HTMLAnchorElement) => {
		const href = anchorElement.href;

		if (isWebLink(href) && chat.onExternalLink) {
			chat.onExternalLink(href, {
				label: anchorElement.textContent?.trim() || href,
				disguised: anchorElement.dataset.disguised !== undefined,
			});

			return;
		}

		anchorElement.click();
	};

	const linkActions = (): MessageMenuLink | undefined => {
		const anchorElement = contextLink();

		if (!anchorElement) return undefined;

		return {
			onOpen: () => openLink(anchorElement),
			onCopy: async () => {
				const copied = await copyText(anchorElement.href);

				if (copied) toast.success("Copied link");
				else toast.error("Couldn't copy link");
			},
		};
	};

	const gif = createMemo(() => {
		const lone = loneLinkEmbed();

		const value =
			gifOfAttachments(view()?.attachments) ?? (lone && gifOfEmbed(lone));

		if (!value || !chat.onToggleGif) return undefined;

		return value;
	});

	const gifAction = () => {
		const value = gif();

		if (!value) return undefined;

		const saved = chat.gifSaved?.(value) ?? false;

		return {
			saved,
			onToggle: () => chat.onToggleGif?.(value, !saved),
		};
	};

	const embedEditor = (): EmbedEditor | undefined => {
		if (!sent() || anchor() || !message().rkey || !chat.onSetEmbeds) {
			return undefined;
		}

		if (own()) return "author";

		return chat.canModerate?.() ? "moderator" : undefined;
	};

	const hiddenByMe = () => {
		return embedEditor() === "author"
			? [...suppression().author]
			: [...suppression().moderator];
	};

	const embedLockedBy = (uri: string) => {
		if (embedEditor() === "author") {
			return suppression().moderator.includes(uri) ? "moderator" : undefined;
		}

		return suppression().author.includes(uri) ? "author" : undefined;
	};

	const [previewsOpen, setPreviewsOpen] = createSignal(false);
	const [previewsMounted, setPreviewsMounted] = createSignal(false);
	const [previewSeed, setPreviewSeed] = createSignal<string[]>([]);

	const saveEmbeds = (uris: string[]) => {
		const editor = embedEditor();

		if (!editor) return Promise.resolve();

		return chat.onSetEmbeds?.(message(), uris, editor) ?? Promise.resolve();
	};

	const openPreviews = (seed?: string) => {
		const base = hiddenByMe();

		setPreviewSeed(seed && !base.includes(seed) ? [...base, seed] : base);
		setPreviewsMounted(true);
		void whenOverlaysClosed().then(() => setPreviewsOpen(true));
	};

	const linkPreviewsAction = () => {
		return embedEditor() && embedUris().length > 0
			? () => openPreviews()
			: undefined;
	};

	const removeEmbed = () => {
		return embedEditor()
			? (uri: string, event: MouseEvent) => {
					if (event.shiftKey) {
						const base = hiddenByMe();

						if (!base.includes(uri)) void saveEmbeds([...base, uri]);

						return;
					}

					openPreviews(uri);
				}
			: undefined;
	};

	const developer = () => {
		const uri = view()?.uri;

		if (!uri || legacy() || !chat.developerMode?.()) return undefined;

		return {
			atUri: uri,
			explorerHref: recordExplorerHref(uri),
		};
	};

	const copyAtUri = () => {
		const uri = developer()?.atUri;

		if (!uri) return;

		void copyText(uri).then((copied) => {
			if (copied) toast.success("AT-URI copied");
		});
	};

	const showInExplorer = () => {
		const href = developer()?.explorerHref;

		if (href) openExternalUrl(href);
	};

	const viewReactionsAction = () => {
		return reactions().length > 0
			? () => openReactors(reactions()[0]?.emoji ?? "")
			: undefined;
	};

	const drawerReactionsAction = () => {
		const first = reactions()[0]?.emoji;

		if (first === undefined) return undefined;

		return () => {
			setReactorsMounted(true);
			void whenOverlaysClosed().then(() => setReactorsEmoji(first));
		};
	};

	const menuItems = () => {
		return (
			<MessageMenuItems
				onEdit={editAction()}
				onReply={replyAction()}
				onForward={forwardMessage}
				onOpenThread={openThreadAction()}
				onSelect={selectAction()}
				onCopyText={message().text ? copy : undefined}
				onCopyMessageLink={copyMessageLinkAction()}
				image={imageActions()}
				gif={gifAction()}
				onLinkPreviews={linkPreviewsAction()}
				onViewReactions={viewReactionsAction()}
				developerMode={!!developer()}
				onCopyAtUri={copyAtUri}
				onShowInExplorer={showInExplorer}
				onDelete={confirmDeleteAction()}
				hidden={hidden()}
				onHide={confirmHideAction()}
				onUnhide={unhideAction()}
			/>
		);
	};

	const editingNow = () => {
		return desktop() && chat.editingKey?.() === message().key
			? {
					value: chat.editDraft?.() ?? editValueOf(message()),
					baseline: editValueOf(message()),
					onChange: (value: RichText) => chat.onEditChange?.(value),
					sources: chat.editSources,
					emoji: { packs: chat.emojiPacks?.() },
					onSave: (value: RichText) => chat.onSaveEdit?.(value),
					onCancel: () => chat.onCancelEdit?.(),
					onEmptySubmit: () => confirmDeleteAction()?.(),
					focusRequest: chat.editFocusRequest?.(),
				}
			: undefined;
	};

	const toolbar = () => {
		return desktop() && sent() && !selecting() ? (
			<MessageToolbar
				own={own()}
				recentReactions={reactable() ? quickOrder().slice(0, 3) : []}
				renderEmoji={renderToolbarEmoji}
				onReact={reactable() ? toggleToolbarQuick : undefined}
				onAddReaction={
					reactable()
						? (event) => setPickerAnchor(event.currentTarget as HTMLElement)
						: undefined
				}
				onEdit={editAction()}
				onReply={replyAction()}
				onForward={forwardMessage}
				onOpenThread={openThreadAction()}
				onCopyText={message().text ? copy : undefined}
				onSelect={own() ? undefined : selectAction()}
				onHide={own() ? undefined : hideAction()}
				onDelete={deleteAction()}
				menu={menuItems()}
				menuOpen={menuOpen()}
				onMenuOpenChange={setMenuOpen}
			/>
		) : undefined;
	};

	const threadLastMessage = () => {
		const value = thread();

		return value
			? threadPreview(value, {
					viewer: data.viewer,
					member: (did) => chat.members().get(did),
					live: (entry) => data.lastMessage(entry.space),
					emoji: (feature) => data.emoji.mention(chat.community().did, feature),
					isBlocked: (did) => data.preferences.isBlocked(did),
					rewriteUrl: blueskyUrlRewriter(data.preferences),
				})
			: undefined;
	};

	const threadCard = () => {
		return (
			<ThreadCard
				name={thread()?.name ?? ""}
				messageCount={thread()?.messageCount ?? 0}
				age={formatAge(thread()?.lastActivityAt ?? "", now())}
				lastMessage={threadLastMessage()}
				unread={thread()?.viewer.hasUnread}
				mentions={thread()?.viewer.unreadMentions}
				private={thread()?.private}
				onOpen={(event) => {
					const value = thread();

					if (value) {
						chat.onOpenThread(value.space, {
							full: desktop() && event.shiftKey,
						});
					}
				}}
				onMenu={handlerWhen(
					chat.onThreadMenu && !selecting() && !desktop(),
					() => {
						const value = thread();

						if (value) chat.onThreadMenu?.(value);
					},
				)}
			/>
		);
	};

	const showAttachments = createMemo(
		() => !hidden() && !blocked() && !!attachmentContent(),
	);

	const attachmentsView = () => {
		return (
			<MessageAttachments
				split={split()}
				embeds={embeds()}
				blueskyLinks={blueskyLinks()}
				loadBlueskyPost={chat.loadBlueskyPost}
				blueskyHost={blueskyHost()}
				inviteLinks={inviteLinks()}
				onOpenSpace={chat.onOpenSpace}
				packLinks={packLinks().map((link) => link.share)}
				platform={chat.platform?.()}
				onRemoveEmbed={removeEmbed()}
				author={author()}
				timestamp={message().timestamp}
				locale={chat.locale}
				onExternalLink={chat.onExternalLink}
			/>
		);
	};

	const row = () => {
		return (
			<MessageRow
				ref={(element) => {
					messageRow = element;
				}}
				platform={platform()}
				author={author()}
				badge={bridged() ? undefined : <PrimaryBadge profile={profile()} />}
				via={viaLabel(profile())}
				timestamp={message().timestamp}
				now={chat.now?.()}
				locale={chat.locale}
				continuation={props.entry().continuation && !collapsed()}
				anonymous={collapsed()}
				edited={!!view()?.updatedAt}
				reply={reply()}
				highlight={
					desktop() && (menuOpen() || contextOpen()) ? "menu" : highlight()
				}
				state={message().state}
				toolbar={toolbar()}
				toolbarOpen={menuOpen() || !!pickerAnchor()}
				onPointerLeave={releaseQuick}
				onFocusOut={(event) => {
					const next = event.relatedTarget as Node | null;
					const row = event.currentTarget;

					if (next && row.contains(next)) return;
					if (!row.matches(":hover")) releaseQuick();
				}}
				editing={editingNow()}
				onRetry={() => chat.onRetry(message())}
				onDelete={() => chat.onDelete(message())}
				onAuthorClick={
					bridged() ? undefined : () => chat.onOpenProfile(message().author)
				}
				onAuthorMenu={
					bridged() || desktop()
						? undefined
						: () => chat.onOpenMemberMenu(message().author)
				}
				wrapAuthor={
					!bridged() && desktop() && chat.memberContextMenu
						? (trigger, wrapperClass) =>
								chat.memberContextMenu?.(
									message().author,
									trigger,
									wrapperClass,
								)
						: undefined
				}
				attachments={showAttachments() ? attachmentsView() : undefined}
				reactions={
					reactions().length > 0 && !collapsed() ? (
						<ReactionBar
							reactions={reactions()}
							renderEmoji={renderReactionEmoji}
							renderTooltipEmoji={renderTooltipReactionEmoji}
							disabled={!reactable()}
							onToggle={(emoji, mine) => react(emoji, !mine)}
							onShowReactors={openReactors}
							onAdd={
								!reactable()
									? undefined
									: desktop()
										? (event?: MouseEvent) => {
												const target = event?.currentTarget;

												if (target instanceof HTMLElement) {
													setPickerAnchor(target);
												}
											}
										: chat.onPickReaction
											? () => chat.onPickReaction?.(message())
											: undefined
							}
						/>
					) : undefined
				}
				thread={
					thread() ? (
						<Show
							when={desktop() && chat.ThreadContextMenu && thread()}
							fallback={threadCard()}
						>
							{(value) => {
								const Menu = chat.ThreadContextMenu as NonNullable<
									typeof chat.ThreadContextMenu
								>;

								return <Menu thread={value()}>{threadCard()}</Menu>;
							}}
						</Show>
					) : undefined
				}
			>
				<Switch fallback={body()}>
					<Match when={blocked()}>
						<HiddenMessage
							reason="blocked"
							shown={!collapsed()}
							onShownChange={setBlockedShown}
						>
							{body()}
							<Show when={attachmentContent()}>{attachmentsView()}</Show>
						</HiddenMessage>
					</Match>
					<Match when={hidden()}>
						<HiddenMessage reason="moderator">
							{body()}
							<Show when={attachmentContent()}>{attachmentsView()}</Show>
						</HiddenMessage>
					</Match>
				</Switch>
			</MessageRow>
		);
	};

	const mobileRow = () => {
		return (
			<SwipeToReply
				enabled={
					!selecting() &&
					canReply() &&
					sent() &&
					controls().swipeLeftAction === "reply"
				}
				onReply={() => chat.onReply(message())}
			>
				<MessageGestures
					longPress
					onLongPress={openDrawer}
					doubleTap={
						sent() &&
						controls().doubleTapEnabled &&
						(controls().doubleTapAction !== "react" || reactable())
					}
					doubleTapAction={controls().doubleTapAction}
					doubleTapEmoji={controls().doubleTapReactionEmoji}
					canEdit={writableOwn()}
					canReply={canReply()}
					onReact={reactable() ? toggleQuick : undefined}
					onEdit={() => chat.onEdit(message())}
					onReply={() => chat.onReply(message())}
				>
					{row()}
				</MessageGestures>
			</SwipeToReply>
		);
	};

	const desktopRow = () => {
		return (
			<MessageContextMenu
				disabled={!!editingNow()}
				onOpenChange={(open) => {
					setContextOpen(open);

					if (!open) {
						setContextLink(undefined);
						setContextImage(undefined);
					}

					requestAnimationFrame(() => {
						restoreSelection();

						if (!open) setContextSelection(undefined);
					});
				}}
				quickReactions={quickReactions()}
				renderEmoji={renderQuickReactionEmoji}
				onReact={toggleQuick}
				onCopySelection={copySelectionAction()}
				link={linkActions()}
				image={imageActions()}
				onAddReaction={
					reactable() ? () => setPickerAnchor(messageRow) : undefined
				}
				onEdit={editAction()}
				onReply={replyAction()}
				onForward={forwardAction()}
				onOpenThread={openThreadAction()}
				onSelect={selectAction()}
				onCopyText={message().text ? copy : undefined}
				onCopyMessageLink={copyMessageLinkAction()}
				gif={gifAction()}
				onLinkPreviews={linkPreviewsAction()}
				onViewReactions={viewReactionsAction()}
				developerMode={!!developer()}
				onCopyAtUri={copyAtUri}
				onShowInExplorer={showInExplorer}
				onDelete={removeAction()}
				onRetry={retryAction()}
				hidden={hidden()}
				onHide={confirmHideAction()}
				onUnhide={unhideAction()}
			>
				{row()}
			</MessageContextMenu>
		);
	};

	return (
		<>
			<div ref={attachRow}>
				<MessageSelectFrame
					selecting={selecting()}
					selected={selection()?.isSelected(message().rkey) ?? false}
					disabled={!selectable()}
					onToggle={(event) => {
						const rkey = message().rkey;

						if (!rkey || !selectable()) return;

						if (event.shiftKey) selection()?.selectRange(rkey);
						else selection()?.toggle(rkey);
					}}
				>
					<Show when={desktop()} fallback={mobileRow()}>
						{desktopRow()}
					</Show>
				</MessageSelectFrame>
			</div>
			<Show when={own()}>
				<ConfirmDialog
					open={confirmingDelete()}
					onOpenChange={setConfirmingDelete}
					title={DELETE_CONFIRM_COPY.title}
					description={DELETE_CONFIRM_COPY.description}
					confirmLabel={DELETE_CONFIRM_COPY.confirm}
					tone="destructive"
					onConfirm={deleteMessage}
				/>
			</Show>
			<Show when={canModerate()}>
				<ConfirmDialog
					open={confirmingHide()}
					onOpenChange={setConfirmingHide}
					title={HIDE_CONFIRM_COPY.title}
					description={HIDE_CONFIRM_COPY.description}
					confirmLabel={HIDE_CONFIRM_COPY.confirm}
					tone="destructive"
					onConfirm={() => chat.onSetHidden?.(message(), true)}
				/>
			</Show>
			<Show when={previewsMounted()}>
				<LinkPreviewsDialog
					open={previewsOpen()}
					onOpenChange={setPreviewsOpen}
					platform={platform()}
					uris={embedUris()}
					hidden={hiddenByMe()}
					staged={previewSeed()}
					lockedBy={embedLockedBy}
					enabled={embedsOn()}
					moderator={embedEditor() === "moderator"}
					onSave={saveEmbeds}
				/>
			</Show>
			<Show when={reactable() && pickerAnchor()}>
				{(anchorElement) => (
					<EmojiPickerPopover
						open
						onOpenChange={(open) => {
							if (!open) setPickerAnchor(undefined);
						}}
						anchorElement={anchorElement()}
						anchorOffset={
							anchorElement() === messageRow ? contextOffset : undefined
						}
						placement={
							anchorElement() === messageRow ? "bottom-start" : "bottom-end"
						}
						label="Add a reaction"
						usage={session.usage()}
						skinTone={session.skinTone()}
						onSkinToneChange={session.setSkinTone}
						packs={chat.emojiPacks?.()}
						customEmoji={chat.pickerEmoji}
						searchPlaceholder="Search reactions"
						onPick={reactWithPick}
					/>
				)}
			</Show>
			<Show when={drawerMounted() && !desktop()}>
				<MessageActionsDrawer
					open={drawerOpen()}
					onOpenChange={setDrawerOpen}
					quickReactions={quickReactions()}
					onReact={reactable() ? toggleQuick : undefined}
					emojiPicker={{
						packs: chat.emojiPacks?.(),
						customEmoji: chat.pickerEmoji,
						usage: session.usage(),
						skinTone: session.skinTone(),
						onSkinToneChange: session.setSkinTone,
					}}
					renderEmoji={renderQuickReactionEmoji}
					onEmojiPick={reactable() ? reactWithPick : undefined}
					onReply={replyAction()}
					onEdit={editAction()}
					onForward={forwardAction()}
					onOpenThread={openThreadAction()}
					onSelect={selectAction()}
					onCopyText={message().text ? copy : undefined}
					onCopyMessageLink={copyMessageLinkAction()}
					image={imageActions()}
					gif={gifAction()}
					onLinkPreviews={linkPreviewsAction()}
					onViewReactions={drawerReactionsAction()}
					onDelete={removeAction()}
					onRetry={retryAction()}
					hidden={hidden()}
					onHide={confirmHideAction()}
					onUnhide={unhideAction()}
					developer={developer()}
				/>
			</Show>
			<Show when={reactorsMounted()}>
				<ReactionsViewer
					platform={platform()}
					open={reactorsEmoji() !== undefined}
					onOpenChange={(open) => {
						if (!open) setReactorsEmoji(undefined);
					}}
					reactions={toReactionGroups(
						view()?.reactions,
						chat.members(),
						chat.viewer(),
						resolveReactionEmoji,
						reactionUnavailable,
					)}
					onEmojiError={refreshReactionEmoji}
					active={reactorsEmoji()}
					onActiveChange={setReactorsEmoji}
					onRemove={reactable() ? (emoji) => react(emoji, false) : undefined}
					onCustomEmojiOpen={
						chat.onCustomEmojiOpen
							? (reaction, anchor) => openReactionEmoji(reaction.emoji, anchor)
							: undefined
					}
					onOpenProfile={(reactor) => chat.onOpenProfile(reactor.id)}
				/>
			</Show>
		</>
	);
};
