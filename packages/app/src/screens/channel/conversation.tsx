import { classifyThrown, createLogger, tidMillis } from "@colibri-social/lib";
import {
	type AttachmentView,
	type BlueskyPostView,
	type ChannelView,
	type Did,
	type GifView,
	type MemberView,
	type MessageView,
	type ProfileView,
	placementOf,
	type ReactionEmojiRef,
	type RoleView,
	type SpaceRef,
	type ThreadView,
	VOICE_CHANNEL,
} from "@colibri-social/sdk";
import {
	Button,
	COMPOSER_TYPING_INSET,
	Composer,
	ComposerBar,
	ConfirmDialog,
	isInsideNestedLayer,
	MessageList,
	type MessageListHandle,
	NameColorProvider,
	NESTED_LAYER_ATTR,
	OPEN_AT_UNREAD,
	ReplyBar,
	type RichEditorHandle,
	type RichEditorSources,
	type RichText,
	SlowDownDialog,
	StatusScreen,
	TypingIndicator,
	toast,
	topEmoji,
	useToday,
} from "@colibri-social/ui";
import { ArchiveDownMinimalisticIcon } from "@solar-icons/solid/bold/archive-down-minimalistic";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { VolumeSmallIcon } from "@solar-icons/solid/bold/volume-small";
import {
	createEffect,
	createMemo,
	createSignal,
	type JSX,
	on,
	onCleanup,
	Show,
	untrack,
} from "solid-js";
import {
	authorForDid,
	displayNameOf,
	memberIdentity,
	toMessageAuthor,
} from "../../data/adapters/authors";
import { fromComposerValue } from "../../data/adapters/facets";
import {
	channelTargetOf,
	type ForwardTarget as ForwardPlace,
} from "../../data/adapters/forward";
import {
	pickedReactionAdds,
	reactionFor,
	reactionShortcode,
} from "../../data/adapters/reactions";
import {
	holderCan,
	viewerCan,
	viewerCanReact,
} from "../../data/channel-permissions";
import { sharedPackIn } from "../../data/emoji/shared-pack";
import { describeError, VOICE_CHAT_UNAVAILABLE } from "../../data/error-copy";
import { isExperimentOn, WEBTILES_EXPERIMENT } from "../../data/experiments";
import { channelSlug, skeyOf, spaceKey } from "../../data/ids";
import {
	createMediaLinkRefresher,
	MediaLinkContext,
} from "../../data/media-link";
import { keepUnchanged } from "../../data/merge";
import { isPingNotification } from "../../data/notification-alerts";
import {
	createComposerDraft,
	editDraftKey,
	type ReplyDraft,
	readEditDraft,
	readReplyDraft,
	writeEditDraft,
	writeReplyDraft,
} from "../../data/persist-drafts";
import { isMentionableRole } from "../../data/role-flags";
import { type ChannelData, useData } from "../../data/store";
import { appVisible } from "../../data/visibility";
import { messageLinkUrl } from "../../native/deep-links";
import { usePlatform } from "../../screen/platform";
import { useOptionalDesktopShell } from "../../shell/desktop/context";
import { isCovered } from "../../shell/desktop/desktop-route";
import { pendingMessageJump } from "../../shell/message-jump";
import { useStack } from "../../shell/stack";
import { displayOrder } from "../../shell/text-channel";
import { markStartup } from "../../startup-timing";
import { openNotificationTarget } from "../inbox/inbox-adapter";
import { uiPresence } from "../members/member-adapter";
import { useMemberMenu } from "../members/member-menu";
import { useProfileSheet } from "../profile/profile-sheet";
import { createThreadMenu } from "../threads/thread-menu";
import { openLinkedChannel } from "./channel-link";
import { composerLinkMatch } from "./composer/link-chips";
import { suppressedLinksFor } from "./composer/link-previews";
import {
	createComposerMedia,
	createReactionPicker,
	gifMessage,
} from "./composer/media";
import { createMediaSession } from "./composer/media/session";
import { rankMembers, recentSenders } from "./composer/mention-candidates";
import { createAttachmentDraft } from "./composer/uploads/attachment-draft";
import { createConversationJumps } from "./conversation-jumps";
import { createForwardPicker } from "./forward/ForwardPicker";
import { createFreshReadGate } from "./fresh-read-gate";
import {
	ChatContextProvider,
	type ChatContextValue,
	ChatRichTextProvider,
} from "./message/chat-context";
import { createCustomEmojiDrawer } from "./message/custom-emoji-drawer";
import { createLinkOpener } from "./message/link-opener";
import type { PackLinkTarget } from "./message/link-targets";
import { DELETE_CONFIRM_COPY, MessageItem } from "./message/MessageItem";
import { type FailedRow, placeFailed } from "./message/place-failed";
import {
	authorGroupKey,
	type ChatMessage,
	editValueOf,
	failChatMessage,
	isHiddenMessage,
	isSelectableMessage,
	pendingChatMessage,
	toChatMessage,
} from "./message/types";
import { lastLegacyKey, migrationSeamLabel } from "./migration-seam";
import { createPendingMediaUrls } from "./pending-media";
import { createSavedPosition } from "./saved-position";
import { createMessageSelection } from "./selection/selection";
import { indexThreadAnchors, threadAnchorKey } from "./thread-anchors";
import { createTypeToFocus } from "./type-to-focus";

export type ConversationOptions = {
	space: string;
	channel: string;
	target: () => SpaceRef | undefined;
	label: () => string;
	isActive: () => boolean;
	thread?: () => ThreadView | undefined;
	locked?: () => boolean;
};

export const DELETED_PING_COPY = "The message that pinged you was deleted.";

const FOCUS_FRAMES = 30;
const SHELL_PANE = "[data-shell-main], [data-shell-thread]";

const CLOSED_THREAD_COPY =
	"This thread is closed. Sending a message reopens it.";

const LOCKED_THREAD_COPY =
	"This thread is locked. Only moderators can post here.";

const OUTSIDE_PARENT_COPY = "That message is in a Space you haven't joined.";

const QUICK_REACTION_COUNT = 4;
const INVALID_HANDLE = "handle.invalid";
const RECENT_SENDER_LIMIT = 5;

const HIDE_FAILED_COPY = {
	hide: "Couldn't hide the message",
	unhide: "Couldn't unhide the message",
} as const;

const log = createLogger("conversation");

const blueskyPosts = new Map<string, Promise<BlueskyPostView | undefined>>();
const SEEN_RATIO = 0.6;
const SEEN_THRESHOLDS = [0, 0.25, 0.5, SEEN_RATIO, 0.8, 1];

const laterRound = (label: string) => {
	return () => toast.info(`${label} arrives in a later round`);
};

export const createConversation = (options: ConversationOptions) => {
	const data = useData();
	const session = createMediaSession(data.preferences);
	const stack = useStack();
	const platform = usePlatform();

	const desktop = () => {
		return platform() === "desktop";
	};

	const shell = useOptionalDesktopShell();

	const modalOpen = () => {
		return shell ? isCovered(shell.stack.route()) : false;
	};

	let mediaAnchor: HTMLElement | undefined;
	const profileSheet = useProfileSheet();
	const memberMenu = useMemberMenu();
	const links = createLinkOpener();
	const attachments = createAttachmentDraft({ maxBytes: data.uploadLimit });
	let editor: RichEditorHandle | undefined;
	let editorFocusRun = 0;

	const keepEditorFocus = (frames = 12) => {
		const run = ++editorFocusRun;

		const step = (left: number) => {
			if (run !== editorFocusRun || editing()) return;

			const element = editor?.element();

			if (!element || left <= 0) return;
			if (!element.contains(document.activeElement)) editor?.focus();

			requestAnimationFrame(() => step(left - 1));
		};

		step(frames);
	};

	const emojiPacks = () => {
		return data.emoji.packs(community()?.did);
	};

	const emojiDrawer = createCustomEmojiDrawer({
		data,
		community: () => community()?.did,
	});

	const media = createComposerMedia({
		get platform() {
			return platform();
		},
		anchor: () => mediaAnchor,
		focusComposer: () => editor?.focus(null),
		blurComposer: () => editor?.blur(),
		guardBack: (onBack) =>
			stack.setPopGuard({
				depth: stack.depth(),
				blocked: () => true,
				onBlocked: onBack,
			}),
		gifs: data.source,
		allowGifs: () => canAttach(),
		packs: emojiPacks,
		customEmoji: (uri) => data.emoji.pickerEmoji(community()?.did, uri),
		onInsertEmoji: (emoji, options) => {
			const focus = desktop() && options?.focus !== false;

			editor?.insertText(emoji, { focus });

			if (focus) keepEditorFocus();
		},
		onInsertCustomEmoji: (picked, options) => {
			const emoji = data.emoji.lookup(picked.id);

			const suggestion = emoji
				? data.emoji.suggestion(emoji)
				: { id: picked.id, name: picked.name, src: picked.src };

			const focus = desktop() && options?.focus !== false;

			editor?.insertCustomEmoji(suggestion, { focus });

			if (focus) keepEditorFocus();
		},
		onBackspace: () => editor?.deleteBackward(),
		onSendGif: (gif) => {
			const current = feed();

			if (!current) return;

			const parent = replyTo()?.rkey;

			setReplyTo(undefined);

			pinWhile(() => void current.send({ ...gifMessage(gif), parent }));
		},
	});

	const reactionPicker = createReactionPicker({
		packs: emojiPacks,
		customEmoji: (uri) => data.emoji.pickerEmoji(community()?.did, uri),
	});

	const openForwardPlace = (target: ForwardPlace) => {
		const chat = {
			kind: "chat" as const,
			space: target.space,
			channel: target.channel,
			channelType: target.channelType,
		};

		if (target.channelType === VOICE_CHANNEL) shell?.setVoiceChatOpen(true);

		if (target.space !== options.space) {
			stack.setRoot({ tab: "spaces", space: target.space });
		}

		const top = stack.top();

		if (target.thread) {
			if (
				top?.kind === "thread" &&
				top.space === target.space &&
				top.thread === target.thread
			) {
				return;
			}

			if (top?.kind === "thread") stack.pop();

			const base = stack.top();

			const onParent =
				base?.kind === "chat" &&
				base.space === target.space &&
				base.channel === target.channel;

			if (!onParent) stack.replaceTop(chat);

			stack.push({ ...chat, kind: "thread", thread: target.thread });

			return;
		}

		stack.replaceTop(chat);
	};

	const openParent = (parent: { rkey: string; channel?: string }) => {
		const here = options.target();

		if (!parent.channel || parent.channel === here) {
			jumps.open(parent.rkey);

			return;
		}

		const target = channelTargetOf(parent.channel, {
			communities: new Map(
				(data.communities.value() ?? []).map((entry) => [entry.did, entry]),
			),
			threadChannelBySpace: (space) => threadBySpace(space)?.channel,
		});

		if (!target) {
			toast.info(OUTSIDE_PARENT_COPY);

			return;
		}

		data.jumps.request({
			channel: parent.channel as SpaceRef,
			rkey: parent.rkey,
			via: "link",
		});

		openForwardPlace(target);
	};

	const forwardPicker = createForwardPicker({ onOpen: openForwardPlace });
	const community = createMemo(() => data.spaceByKey(options.space));

	const space = createMemo(() => {
		const current = community();

		return current ? data.space(current) : undefined;
	});

	const view = createMemo(() => space()?.channelBySlug(options.channel));

	const writable = () => {
		return (
			view()?.viewer.canPost !== false &&
			options.thread?.()?.viewer.canPost !== false
		);
	};

	const unavailable = createMemo<
		"space" | "channel" | "thread" | "voiceChat" | undefined
	>(() => {
		if (data.communities.loading()) return undefined;

		const current = space();

		if (!current) return "space";

		if (current.channels.loading() || current.channels.error()) {
			return undefined;
		}

		if (!view()) return "channel";

		return options.locked?.() ? "voiceChat" : undefined;
	});

	const feed = createMemo(() => {
		const ref = options.target();

		return ref ? data.channel(ref) : undefined;
	});

	const rateLimited = () => {
		const ref = options.target();

		return !!ref && data.outbox.isRateLimited(ref);
	};

	createEffect(() => {
		const ref = options.target();

		if (ref) onCleanup(data.holdChannel(ref));
	});

	const [replyDraft, setReplyDraft] = createSignal<ReplyDraft>();

	createEffect(
		on(
			() => feed()?.channel,
			(channel) => setReplyDraft(channel ? readReplyDraft(channel) : undefined),
		),
	);

	const setReplyTo = (message: ChatMessage | undefined) => {
		const channel = untrack(feed)?.channel;

		const draft = message?.rkey
			? { rkey: message.rkey, author: message.author }
			: undefined;

		if (channel) writeReplyDraft(channel, draft);

		setReplyDraft(draft);
	};

	const [editing, setEditingTarget] = createSignal<ChatMessage>();
	const [editFocusRequest, setEditFocusRequest] = createSignal(0);

	const setEditing = (message: ChatMessage | undefined) => {
		if (message) editorFocusRun++;

		if (message && editing()?.key === message.key) {
			setEditFocusRequest((count) => count + 1);
		}

		setEditingTarget(message);
	};

	const muted = () => {
		const ref = options.target();

		return ref ? data.isMuted(ref) : false;
	};

	const setMuted = (next: boolean) => {
		const ref = options.target();

		if (ref) data.setMuted(ref, next);
	};

	let list: MessageListHandle | undefined;

	createEffect(
		on(
			replyDraft,
			(reply) => {
				if (!reply) list?.releaseHold();
			},
			{ defer: true },
		),
	);

	const pinWhile = (insert: () => void) => {
		list?.scrollToBottom({ smooth: false });
		insert();
		list?.scrollToBottom({ smooth: false });
	};

	const [deletedPing, setDeletedPing] = createSignal(false);
	const [jumping, setJumping] = createSignal(0);
	const handledOrphans = new Set<string>();
	let openedAt = new Date().toISOString();

	createEffect(
		on(options.target, () => {
			setDeletedPing(false);
			handledOrphans.clear();
			openedAt = new Date().toISOString();
		}),
	);

	const confirmOrphans = async (
		ref: SpaceRef,
		current: ChannelData,
		orphans: readonly { id: string; message?: { rkey: string } }[],
	) => {
		const missing: string[] = [];
		const unreadable: string[] = [];

		for (const entry of orphans) {
			const rkey = entry.message?.rkey;

			if (!rkey) {
				unreadable.push(entry.id);

				continue;
			}

			try {
				if (!(await current.loadAround(rkey))) missing.push(entry.id);
			} catch (thrown) {
				handledOrphans.delete(entry.id);

				log.warn("checking a pinged message failed", {
					code: classifyThrown(thrown, { method: "channel.listMessages" }).code,
				});
			}
		}

		if (missing.length === 0 && unreadable.length === 0) return;
		if (options.target() !== ref) return;

		setDeletedPing(true);
		data.notifications.forget(unreadable);
		void data.notifications.markRead(missing).catch(() => {});
	};

	createEffect(() => {
		const ref = options.target();
		const current = feed();

		if (!ref || !current?.ready() || !current.confirmed()) return;

		if (
			current.hasNewer() ||
			current.loadingOlder() ||
			current.loadingNewer()
		) {
			return;
		}

		if (jumping() > 0 || data.jumps.pending()?.channel === ref) return;

		const messages = current.messages();
		const first = messages[0];
		const last = messages.at(-1);
		const oldest = first && placementOf(first);
		const newest = last && placementOf(last);

		if (!newest) return;

		const present = new Set(messages.map((message) => message.rkey));
		const complete = !current.hasOlder();

		const orphans = data.notifications.items().filter((entry) => {
			if (!isPingNotification(entry)) return false;
			if (handledOrphans.has(entry.id)) return false;
			if (data.notifications.isMoved(entry)) return false;
			if (entry.seenAt && entry.seenAt < openedAt) return false;
			if ((entry.thread ?? entry.channel) !== ref) return false;

			const message = entry.message;

			if (!message) return true;

			const placement = placementOf(message);

			if (present.has(message.rkey) || placement > newest) return false;

			return complete || (!!oldest && placement > oldest);
		});

		if (orphans.length === 0) return;

		for (const entry of orphans) handledOrphans.add(entry.id);

		untrack(() => void confirmOrphans(ref, current, orphans));
	});

	const isActive = options.isActive;

	const readFresh = createFreshReadGate({
		feed,
		isActive,
		data,
	});

	const savedPosition = createSavedPosition({
		positions: data.scrollPositions,
		feed,
		revealed: () => revealed(),
		isActive: options.isActive,
		jumpPending: (channel) =>
			!!pendingMessageJump() || data.jumps.pending()?.channel === channel,
		items: () => items(),
		keyFor: (rkey) => keyFor(rkey),
		setJumping,
	});

	let entered: ChannelData | undefined;
	let leftForFullThread = false;
	let enteredUnready = false;
	const [activeFeed, setActiveFeed] = createSignal<ChannelData>();
	let readWhenShown: ChannelData | undefined;

	const readOnEntry = (current: ChannelData) => {
		if (untrack(appVisible)) {
			readWhenShown = undefined;
			untrack(() => current.markRead());
		} else {
			readWhenShown = current;
		}
	};

	createEffect(
		on(appVisible, (shown) => {
			if (!shown) {
				if (untrack(atBottom)) readWhenShown ??= untrack(activeFeed);

				return;
			}

			const pending = readWhenShown;

			if (!pending || untrack(activeFeed) !== pending) return;

			readWhenShown = undefined;
			pending.markRead();
		}),
	);

	createEffect(() => {
		const current = feed();

		if (!current || !isActive() || !readFresh(current)) return;

		const returning = leftForFullThread && entered === current;
		const fresh = entered !== current || returning;

		leftForFullThread = false;
		entered = current;

		enteredUnready = !untrack(current.ready);

		const firstUnread = untrack(() => current.enter(fresh));

		const mounted = returning || !fresh;

		const keepsPlace = mounted
			? !!list && !list.isAtBottom()
			: savedPosition.appliesTo(current.channel);

		if (firstUnread && mounted && !keepsPlace) {
			const key = data.nonceFor(firstUnread) ?? firstUnread;

			requestAnimationFrame(() => list?.jumpTo(key, OPEN_AT_UNREAD));
		}

		onCleanup(() => {
			const top = untrack(stack.mounted).at(-1);

			leftForFullThread = top?.kind === "thread" && top.presentation === "full";
		});

		onCleanup(data.showChannel(current.channel));

		if (options.space && options.channel) {
			data.setLastChannel(options.space, options.channel);
		}

		if (!firstUnread || !keepsPlace) readOnEntry(current);

		setActiveFeed(current);

		onCleanup(() => setActiveFeed(undefined));
	});

	createEffect(
		on(
			() => feed()?.ready() ?? false,
			(ready) => {
				const current = untrack(activeFeed);

				if (!ready || !enteredUnready || !current) return;
				if (current !== untrack(feed)) return;

				enteredUnready = false;

				const firstUnread = untrack(() => current.enter(true));

				if (!firstUnread || !savedPosition.appliesTo(current.channel)) {
					readOnEntry(current);
				}
			},
			{ defer: true },
		),
	);

	const memberMap = createMemo(
		() =>
			new Map<string, MemberView>(
				(space()?.members.value() ?? []).map((member) => [
					member.actor.did,
					member,
				]),
			),
	);

	const roleMap = createMemo(
		() =>
			new Map<string, RoleView>(
				(space()?.roles.value() ?? []).map((role) => [role.rkey, role]),
			),
	);

	const authorCanAttach = (did: string) => {
		const channel = view();

		if (!channel || did === community()?.did) return true;

		const category = space()
			?.categories.value()
			?.find((entry) => entry.rkey === channel.category);

		const holder = {
			did: did as Did,
			roles: memberMap().get(did)?.roles ?? [],
		};

		return holderCan(
			holder,
			[...roleMap().values()],
			"message.attach",
			channel,
			category,
		);
	};

	const channelMap = createMemo(
		() =>
			new Map<string, ChannelView>(
				(space()?.channels.value() ?? []).map((entry) => [
					channelSlug(entry),
					entry,
				]),
			),
	);

	const threadsByAnchor = createMemo(() =>
		indexThreadAnchors(feed()?.threads.value() ?? [], options.target()),
	);

	const threadsByAnchorRkey = createMemo(() => {
		const map = new Map<string, ThreadView>();

		for (const thread of threadsByAnchor().values()) {
			const rkey = thread.anchor?.rkey;

			if (rkey && !map.has(rkey)) map.set(rkey, thread);
		}

		return map;
	});

	const [revealed, setRevealed] = createSignal(
		untrack(() => {
			const current = feed();

			return (
				!!current?.ready() &&
				current.messages().length > 0 &&
				data.readFresh(current.channel) &&
				savedPosition.inPlace(current)
			);
		}),
	);

	createEffect(() => {
		const current = feed();

		if (revealed() || !current?.ready() || !readFresh(current)) return;
		if (!savedPosition.ready(current) || stack.moving()) return;

		const frame = requestAnimationFrame(() =>
			requestAnimationFrame(() => setRevealed(true)),
		);

		onCleanup(() => cancelAnimationFrame(frame));
	});

	createEffect(() => {
		if (revealed()) markStartup("first-channel-paint");
	});

	const [atBottom, setAtBottom] = createSignal(false);

	const readableFeed = () => {
		const current = feed();

		if (
			!isActive() ||
			!atBottom() ||
			savedPosition.restoring() ||
			!revealed() ||
			activeFeed() !== current ||
			modalOpen() ||
			!appVisible() ||
			!current?.ready() ||
			current.messages().length === 0
		) {
			return undefined;
		}

		return current;
	};

	createEffect(
		on(
			() => {
				const current = readableFeed();

				return { current, confirmed: current?.confirmed() };
			},
			({ current }) => current?.markRead(),
		),
	);

	const threadSlug = () => {
		const ref = options.target();

		return options.thread && ref ? skeyOf(ref) : undefined;
	};

	const jumps = createConversationJumps({
		list: () => list,
		feed,
		target: options.target,
		revealed,
		jumps: data.jumps,
		scope: () => {
			const thread = threadSlug();

			return {
				space: options.space,
				channel: options.channel,
				...(thread ? { thread } : {}),
			};
		},
		keyFor: (rkey) => keyFor(rkey),
		setJumping,
		showDeletedPing: () => setDeletedPing(true),
		openMovedPing: (rkey) => {
			const ref = options.target();

			const moved = data.notifications
				.items()
				.find(
					(entry) =>
						entry.message?.rkey === rkey &&
						(entry.thread ?? entry.channel) !== ref,
				);

			if (!moved) return false;

			openNotificationTarget(stack, data.jumps.request, moved, shell);

			return true;
		},
	});

	const focusMoved = (before: Element | null) => {
		const now = document.activeElement;

		return now !== before && !!now && now !== document.body;
	};

	const focusInOtherPane = () => {
		const own = editor?.element()?.closest(SHELL_PANE);
		const focused = document.activeElement?.closest(SHELL_PANE);

		return !!own && !!focused && own !== focused;
	};

	const ownsKeystroke = () => {
		const own = editor?.element()?.closest(SHELL_PANE);

		if (!own) return false;

		const focused = document.activeElement?.closest(SHELL_PANE);

		return focused ? focused === own : own.hasAttribute("data-shell-main");
	};

	const overlayOpen = () => {
		return (
			isInsideNestedLayer(document.activeElement) ||
			!!document.querySelector(`[${NESTED_LAYER_ATTR}][data-expanded]`)
		);
	};

	const focusWhenReady = (frames: number, before: Element | null) => {
		if (frames <= 0 || !isActive() || modalOpen() || !writable()) return;
		if (focusMoved(before) || overlayOpen() || focusInOtherPane()) return;

		const element = editor?.element();

		if (element?.isConnected) {
			if (!element.contains(document.activeElement)) editor?.focus();

			return;
		}

		requestAnimationFrame(() => focusWhenReady(frames - 1, before));
	};

	createEffect(
		on(
			() => [desktop() && isActive(), options.target()] as const,
			([active, ref]) => {
				if (!active || !ref) return;

				const before = document.activeElement;

				const frame = requestAnimationFrame(() =>
					focusWhenReady(FOCUS_FRAMES, before),
				);

				onCleanup(() => cancelAnimationFrame(frame));
			},
		),
	);

	createTypeToFocus({
		shortcuts: shell?.shortcuts,
		listening: () => desktop() && isActive(),
		enabled: () => !modalOpen() && writable() && !overlayOpen() && !editing(),
		ownsKeystroke,
		focus: () => editor?.focus("end"),
		editor: () => editor?.element(),
		empty: () => editor?.isEmpty() ?? true,
	});

	const canStartThread = () => {
		const ref = options.target();

		if (!ref || ref.includes("/social.colibri.beta.channel.thread/")) {
			return false;
		}

		return viewerCan(community(), view(), "thread.create");
	};

	const startThread = (message: ChatMessage) => {
		if (!message.rkey || message.state !== "sent") return;

		stack.push({
			kind: "threadDraft",
			space: options.space,
			channel: options.channel,
			anchor: message.rkey,
		});
	};

	const canModerate = () => {
		return viewerCan(community(), view(), "label.apply");
	};

	const canReact = () => {
		return viewerCanReact(
			community(),
			view(),
			space()?.channels.value() ?? [],
			writable(),
		);
	};

	const canAttach = () => {
		return writable() && viewerCan(community(), view(), "message.attach");
	};

	createEffect(() => {
		if (view() && !canAttach() && attachments.hasAttachments()) {
			attachments.clear();
		}
	});

	const [shownBlocked, setShownBlocked] = createSignal<ReadonlySet<string>>(
		new Set(),
	);

	const blockedShown = (key: string) => {
		return shownBlocked().has(key);
	};

	const setBlockedShown = (key: string, shown: boolean) => {
		setShownBlocked((current) => {
			const next = new Set(current);

			if (shown) next.add(key);
			else next.delete(key);

			return next;
		});
	};

	const groupKeyFor = (message: MessageView, key: string) => {
		const collapsed =
			message.author.did !== data.viewer.did &&
			data.preferences.isBlocked(message.author.did) &&
			!blockedShown(key);

		return collapsed ? `blocked ${key}` : authorGroupKey(message.author);
	};

	const cache = new WeakMap<MessageView, ChatMessage>();
	let settled = new Map<string, MessageView>();
	const pendingMedia = createPendingMediaUrls();

	onCleanup(pendingMedia.dispose);

	const items = createMemo<ChatMessage[]>(() => {
		const current = feed();

		if (!current || !revealed()) return [];

		const threads = threadsByAnchor();
		const communityDid = community()?.did;

		const showsHidden =
			canModerate() &&
			!(communityDid && data.preferences.hidesModerated(communityDid));

		const viewerDid = data.viewer.did;
		const previous = settled;
		const next = new Map<string, MessageView>();

		const sent = current
			.messages()
			.filter(
				(message) =>
					showsHidden ||
					message.author.did === viewerDid ||
					!isHiddenMessage(message),
			)
			.map((incoming) => {
				const known = previous.get(incoming.rkey);
				const message = known ? keepUnchanged(known, incoming) : incoming;

				next.set(message.rkey, message);

				const thread = threads.get(
					threadAnchorKey(message.author.did, message.rkey),
				);

				const key = data.nonceFor(message.rkey);
				const groupKey = groupKeyFor(message, key ?? message.rkey);
				const cached = cache.get(message);

				if (
					cached &&
					cached.thread === thread &&
					cached.key === (key ?? message.rkey) &&
					cached.groupKey === groupKey
				) {
					return cached;
				}

				const chat = { ...toChatMessage(message, { key, thread }), groupKey };

				cache.set(message, chat);

				return chat;
			});

		settled = next;

		const viewer = data.viewer.did;
		const landed = new Set(current.messages().map((message) => message.rkey));

		const waiting = current
			.pending()
			.filter((entry) => !landed.has(entry.rkey));

		pendingMedia.keep(
			new Set(
				waiting.flatMap((entry) =>
					(entry.uploads ?? []).map((upload) => upload.file),
				),
			),
		);

		const pending: ChatMessage[] = [];
		const failed: FailedRow[] = [];

		for (const entry of waiting) {
			const parent = entry.parent
				? current.messages().find((message) => message.rkey === entry.parent)
				: undefined;

			const keyed = tidMillis(entry.rkey);

			const message = pendingChatMessage({
				nonce: entry.nonce,
				author: viewer,
				text: entry.text,
				facets: entry.facets,
				parent,
				createdAt:
					entry.state === "failed" && keyed !== undefined
						? new Date(keyed).toISOString()
						: entry.createdAt,
				attachments: [
					...(entry.attachments ?? []),
					...(entry.uploads ?? []).map((upload) => ({
						url: pendingMedia.urlFor(upload) as AttachmentView["url"],
						mimeType: upload.file.type || "application/octet-stream",
						name: upload.file.name,
						size: upload.file.size,
						...(upload.spoiler ? { spoiler: true } : {}),
						...(upload.alt ? { alt: upload.alt } : {}),
					})),
				],
				uploadProgress:
					entry.uploads && entry.state !== "failed"
						? [
								...(entry.attachments ?? []).map(() => undefined),
								...entry.uploads.map((upload) =>
									upload.failed ? undefined : upload.progress,
								),
							]
						: undefined,
			});

			if (entry.state === "failed") {
				failed.push({
					rkey: entry.rkey,
					message: failChatMessage(message, entry.failure),
				});
			} else pending.push(message);
		}

		const placed = failed.length
			? placeFailed(sent, failed, {
					messages: current.messages(),
					hasOlder: current.hasOlder(),
					hasNewer: current.hasNewer(),
				})
			: sent;

		return [...placed, ...pending];
	});

	const replyTo = createMemo<ChatMessage | undefined>(() => {
		const draft = replyDraft();

		if (!draft) return undefined;

		const loaded = items().find((message) => message.rkey === draft.rkey);

		if (loaded) return loaded;

		return {
			key: data.nonceFor(draft.rkey) ?? draft.rkey,
			rkey: draft.rkey,
			author: draft.author,
			timestamp: new Date().toISOString(),
			state: "sent",
			text: "",
			facets: [],
		};
	});

	const hideOwnerBadge = createMemo(() => community()?.hideOwnerBadge ?? false);

	const directory = () => {
		return {
			members: memberMap(),
			roles: roleMap(),
			hideOwnerBadge: hideOwnerBadge(),
		};
	};

	const bridgedNames = createMemo(() => {
		const names = new Map<string, string>();

		for (const message of feed()?.messages() ?? []) {
			const bridge = message.author.bridge;

			if (bridge && message.author.displayName) {
				names.set(
					`${bridge.registration} ${bridge.remoteId}`,
					message.author.displayName,
				);
			}

			for (const reaction of message.reactions) {
				for (const reactor of reaction.bridgedReactors ?? []) {
					const key = `${reactor.registration} ${reactor.remoteId}`;

					if (!names.has(key)) names.set(key, reactor.name);
				}
			}
		}

		return names;
	});

	const viewedProfiles = createMemo(() => {
		const profiles = new Map<string, ProfileView>();

		for (const message of feed()?.messages() ?? []) {
			if (!message.author.bridge && !profiles.has(message.author.did)) {
				profiles.set(message.author.did, message.author);
			}
		}

		return profiles;
	});

	const nameOf = (did: string) => {
		const member = memberMap().get(did);

		if (member) return displayNameOf(member.actor, member);
		if (did === data.viewer.did) return displayNameOf(data.viewer);

		const profile = viewedProfiles().get(did);

		return profile ? displayNameOf(profile) : "Someone";
	};

	const nameOfMessage = (message: ChatMessage) => {
		const profile = message.view?.author;

		return profile
			? toMessageAuthor(profile, directory()).name
			: nameOf(message.author);
	};

	const seamAfter = createMemo(() =>
		community()?.migration ? lastLegacyKey(items()) : undefined,
	);

	const seamLabel = () => {
		const migration = community()?.migration;

		if (!migration) return undefined;

		const handle = memberMap().get(migration.by)?.actor.handle;

		return migrationSeamLabel(migration, handle);
	};

	const keyFor = (rkey: string) => {
		return data.nonceFor(rkey) ?? rkey;
	};

	const unseen = createMemo(() => {
		const ref = options.target();
		const byMessage = new Map<string, string[]>();

		if (!ref) return byMessage;

		for (const entry of data.notifications.items()) {
			if (entry.seenAt || !entry.message) continue;
			if ((entry.thread ?? entry.channel) !== ref) continue;

			const ids = byMessage.get(entry.message.rkey);

			if (ids) ids.push(entry.id);
			else byMessage.set(entry.message.rkey, [entry.id]);
		}

		return byMessage;
	});

	const visibleMessages = new Set<string>();
	const seenTargets = new Map<Element, string>();
	let seenObserver: IntersectionObserver | undefined;

	const canSee = () => {
		return isActive() && !modalOpen() && !stack.moving() && appVisible();
	};

	const flushSeen = () => {
		if (visibleMessages.size === 0 || !untrack(canSee)) return;

		const byMessage = untrack(unseen);

		const ids = [...visibleMessages].flatMap(
			(rkey) => byMessage.get(rkey) ?? [],
		);

		if (ids.length > 0) void data.notifications.markRead(ids).catch(() => {});
	};

	const onSeenEntries = (entries: IntersectionObserverEntry[]) => {
		for (const entry of entries) {
			const rkey = seenTargets.get(entry.target);

			if (!rkey) continue;

			const viewport = entry.rootBounds?.height ?? window.innerHeight;

			const seen =
				entry.isIntersecting &&
				(entry.intersectionRatio >= SEEN_RATIO ||
					entry.intersectionRect.height >= viewport * SEEN_RATIO);

			if (seen) visibleMessages.add(rkey);
			else visibleMessages.delete(rkey);
		}

		flushSeen();
	};

	const observeSeen = (element: HTMLElement, rkey: string) => {
		seenObserver ??= new IntersectionObserver(onSeenEntries, {
			threshold: SEEN_THRESHOLDS,
		});

		seenTargets.set(element, rkey);
		seenObserver.observe(element);

		return () => {
			seenObserver?.unobserve(element);
			seenTargets.delete(element);
			visibleMessages.delete(rkey);
		};
	};

	createEffect(() => {
		if (!canSee()) return;

		unseen();
		flushSeen();
	});

	onCleanup(() => {
		seenObserver?.disconnect();
	});

	const selection = createMessageSelection({
		data,
		stack,
		spaceKey: options.space,
		community,
		space,
		feed,
		parent: view,
		anchoredThreads: threadsByAnchorRkey,
		isActive,
		desktop,
	});

	createEffect(
		on(
			() => stack.moving() || selection.active(),
			(covered) => {
				if (covered) media.close();
			},
			{ defer: true },
		),
	);

	const inlineEditKey = () => {
		const target = editing();
		const channel = feed()?.channel;

		return desktop() && channel && target?.rkey
			? editDraftKey(channel, target.rkey)
			: undefined;
	};

	const threadMenu = createThreadMenu({
		space: options.space,
		channel: options.channel,
	});

	const emojiRefOf = (ref: { uri: string; cid?: string }) => {
		return (
			ref.cid ? { uri: ref.uri, cid: ref.cid } : { uri: ref.uri }
		) as ReactionEmojiRef;
	};

	const reactionEmojiRef = (
		message: ChatMessage,
		emoji: string,
		pickedUri?: string,
	) => {
		const picked = pickedUri
			? data.emoji.resolve(community()?.did, pickedUri)
			: undefined;

		if (picked) return emojiRefOf(picked.ref);

		const existing = reactionFor(message.view?.reactions, emoji)?.customEmoji;

		if (existing) return existing;

		const name = reactionShortcode(emoji);
		const current = community();

		const found =
			name && current ? data.emoji.find(current.did, name) : undefined;

		return found ? emojiRefOf(found.ref) : undefined;
	};

	const threadBySpace = (space: string) => {
		return (
			data.threads.find(space as SpaceRef) ??
			feed()
				?.threads.value()
				?.find((thread) => thread.space === space)
		);
	};

	const today = useToday();

	const quickReactions = createMemo(() =>
		topEmoji(session.usage(), QUICK_REACTION_COUNT, (uri) =>
			data.emoji.reactionShortcode(community()?.did, uri),
		),
	);

	const chat: ChatContextValue = {
		viewer: () => data.viewer.did,
		platform,
		editingKey: () => editing()?.key,
		editFocusRequest,
		replyingKey: () => replyTo()?.key,
		editDraft: () => {
			const key = inlineEditKey();

			return key ? readEditDraft(key) : undefined;
		},
		onEditChange: (value) => {
			const key = inlineEditKey();

			if (key) writeEditDraft(key, value);
		},
		onSaveEdit: async (value) => {
			const key = inlineEditKey();
			const saved = await saveEdit(value);

			if (saved && key) writeEditDraft(key, undefined);

			return saved;
		},
		onCancelEdit: () => {
			const key = inlineEditKey();

			if (key) writeEditDraft(key, undefined);

			setEditing(undefined);
			editor?.focus();
		},
		get editSources() {
			return sources;
		},
		emojiPacks,
		customEmoji: (name) => {
			const current = community();
			const emoji = current ? data.emoji.find(current.did, name) : undefined;

			return emoji
				? { id: emoji.id, name: emoji.name, src: emoji.image, alt: emoji.alt }
				: undefined;
		},
		customEmojiByUri: (uri) => {
			const emoji = data.emoji.resolve(community()?.did, uri);

			return emoji
				? { id: emoji.id, name: emoji.name, src: emoji.image, alt: emoji.alt }
				: undefined;
		},
		pickerEmoji: (uri) => data.emoji.pickerEmoji(community()?.did, uri),
		refreshCustomEmoji: (uri, src) => data.emoji.refreshImage(uri, src),
		customEmojiUnavailable: (reaction) => {
			const uri = reaction.customEmoji?.uri;
			const current = community()?.did;

			const state = uri
				? data.emoji.availability(current, uri)
				: data.emoji.availabilityByName(current);

			return state === "unavailable";
		},
		onCustomEmojiOpen: (emoji, anchor) => emojiDrawer.open(emoji, anchor),
		customEmojiDetails: emojiDrawer.details,
		onCustomEmojiFocus: emojiDrawer.focus,
		customEmojiFeature: (feature) =>
			data.emoji.mention(community()?.did, feature),
		community: () => community() as NonNullable<ReturnType<typeof community>>,
		members: memberMap,
		bridgedName: (registration, remoteId) =>
			bridgedNames().get(`${registration} ${remoteId}`),
		roles: roleMap,
		channels: channelMap,
		communities: () =>
			new Map(
				(data.communities.value() ?? []).map((entry) => [entry.did, entry]),
			),
		presenceOf: (did) => data.presenceOf(did as Did),
		membersLoaded: () => !!space()?.members.value(),
		threadName: (space) => threadBySpace(space)?.name,
		threadChannel: (space) => threadBySpace(space)?.channel,
		threadNameIn: (channel, thread) => {
			const parent = channelMap().get(channel);

			if (!parent) return undefined;

			return data
				.threadsOf(parent.space)
				.value()
				?.find((entry) => skeyOf(entry.space) === thread)?.name;
		},
		categoryName: (rkey) =>
			space()
				?.categories.value()
				?.find((category) => category.rkey === rkey)?.name,
		onOpenForwardSource: (target) => {
			const chat = {
				kind: "chat" as const,
				space: target.space,
				channel: target.channel,
				channelType: target.channelType,
			};

			if (target.space !== options.space) {
				stack.setRoot({ tab: "spaces", space: target.space });
			}

			const top = stack.top();

			const onChat =
				top?.kind === "chat" &&
				top.space === target.space &&
				top.channel === target.channel;

			if (target.thread) {
				if (top?.kind === "thread" && top.thread === target.thread) return;
				if (!onChat) stack.replaceTop(chat);

				stack.push({ ...chat, kind: "thread", thread: target.thread });

				return;
			}

			if (!onChat) stack.replaceTop(chat);
		},
		controls: data.controls,
		now: today,
		quickReactions,
		onRecordEmoji: (emoji) => session.recordEmoji(emoji),
		canPost: () => writable(),
		canReact,
		locked: () => !!options.thread?.()?.locked && !writable(),
		developerMode: () => data.controls().developerMode,
		viewerRoles: () => memberMap().get(data.viewer.did)?.roles ?? [],
		authorCanAttach,
		linkEmbedsEnabled: () =>
			(view()?.linkEmbeds ?? community()?.linkEmbeds) !== false,
		gifSaved: (gif) => media.favorites().some((entry) => entry.url === gif.url),
		onToggleGif: (gif, save) => {
			const saved = media.favorites().find((entry) => entry.url === gif.url);

			media.setFavorite((saved as GifView | undefined) ?? gif, save);
			toast.success(save ? "Saved GIF" : "Removed saved GIF");
		},
		blockedShown,
		onBlockedShownChange: setBlockedShown,
		onSetEmbeds: async (message, uris, as) => {
			const current = feed();

			if (!current || !message.rkey) return;

			const method =
				as === "author" ? "setSuppressedEmbeds" : "setModeratedEmbeds";

			try {
				await current.setSuppressedEmbeds(message.rkey, uris, as);
			} catch (error) {
				log.error("updating link previews failed", {
					code: classifyThrown(error, { method }).code,
				});

				toast.error("Couldn't update link previews");
			}
		},
		onOpenSpace: (community) => {
			stack.popTo(0);
			stack.setRoot({ tab: "spaces", space: spaceKey(community) });
		},
		loadBlueskyPost: (url) => {
			const cached = blueskyPosts.get(url);

			if (cached) return cached;

			const request = data.source.getBlueskyPost(url).catch((error) => {
				blueskyPosts.delete(url);

				log.warn("loading a Bluesky post failed", {
					code: classifyThrown(error, { method: "getBlueskyPost" }).code,
				});

				return undefined;
			});

			blueskyPosts.set(url, request);

			return request;
		},
		onReply: (message) => {
			list?.holdInView(message.key);
			setEditing(undefined);
			setReplyTo(message);
			editor?.focus("end");
		},
		onEdit: (message) => {
			setReplyTo(undefined);
			setEditing(message);
		},
		onExternalLink: links.onExternalLink,
		canModerate,
		onSetHidden: async (message, hidden) => {
			const current = feed();

			if (!current || !message.rkey) return;

			try {
				await current.setHidden(message.rkey, hidden);
			} catch (thrown) {
				const error = classifyThrown(thrown, {
					method: hidden ? "message.hide" : "message.unhide",
				});

				log.warn("changing message visibility failed", { code: error.code });

				toast.error(hidden ? HIDE_FAILED_COPY.hide : HIDE_FAILED_COPY.unhide, {
					description: describeError(error).description,
				});
			}
		},
		onPickReaction: (message) =>
			reactionPicker.open((emoji, uri) => {
				if (message.rkey) {
					void feed()?.react(
						message.rkey,
						emoji,
						pickedReactionAdds(message.view?.reactions, emoji),
						reactionEmojiRef(message, emoji, uri),
					);
				}
			}),
		messageLink: (message) => {
			const thread = threadSlug();
			const channelType = view()?.type;

			if (!message.rkey || message.state !== "sent" || !options.target()) {
				return undefined;
			}

			return messageLinkUrl({
				space: options.space,
				channel: options.channel,
				...(channelType ? { channelType } : {}),
				...(thread ? { thread } : {}),
				rkey: message.rkey,
			});
		},
		onForward: (message) => {
			const current = feed();

			if (!message.rkey || !current) return;

			forwardPicker.open({
				channel: current.channel,
				parent: view()?.space,
				rkey: message.rkey,
				preview: message.text || "Attachment",
			});
		},
		onDelete: (message) => {
			const current = feed();

			if (!current) return;

			if (message.state !== "sent") {
				current.discard(message.key);

				return;
			}

			if (message.rkey) void current.remove(message.rkey);
		},
		onReact: (message, emoji, add, uri) => {
			if (message.rkey) {
				void feed()?.react(
					message.rkey,
					emoji,
					add,
					reactionEmojiRef(message, emoji, uri),
				);
			}
		},
		onRetry: (message) => void feed()?.retry(message.key),
		onJumpTo: (rkey) => jumps.open(rkey),
		onOpenParent: openParent,
		onOpenThread: (thread, open) =>
			stack.push({
				kind: "thread",
				space: options.space,
				channel: options.channel,
				thread: skeyOf(thread),
				...(open?.full && desktop() ? { presentation: "full" as const } : {}),
			}),
		onThreadMenu: (thread) => threadMenu.open(thread),
		ThreadContextMenu: threadMenu.ContextMenu,
		isUnseen: (rkey) => unseen().has(rkey),
		observeSeen,
		overlays: () => (
			<>
				<threadMenu.Overlay />
				<emojiDrawer.Overlay />
			</>
		),
		get onStartThread() {
			return canStartThread() ? startThread : undefined;
		},
		onOpenProfile: (did, anchor) =>
			profileSheet.open(did, options.space, { element: anchor }),
		onOpenMemberMenu: (did) => memberMenu.open(did, options.space),
		memberContextMenu: (did, trigger, wrapperClass) =>
			memberMenu.contextMenu(did, options.space, trigger, wrapperClass),
		onOpenChannel: (skey) =>
			openLinkedChannel({
				space: options.space,
				skey,
				channel: channelMap().get(skey),
				stack,
				desktop: desktop(),
				confirmJoin: data.controls().confirmVoiceJoin,
			}),
		selection,
		onExtendSelection: (position) => {
			const next = items()[position - 1];

			if (!next || !list?.focusMessage(next.key)) return;
			if (next.rkey && isSelectableMessage(next)) selection.begin(next.rkey);
		},
	};

	const memberSuggestionOf = (member: MemberView) => {
		return {
			did: member.actor.did,
			name: displayNameOf(member.actor, member),
			handle: member.actor.handle,
			avatarSrc: member.actor.avatar,
			presence: uiPresence(data.presenceOf(member.actor.did)),
			...memberIdentity(member, directory()),
		};
	};

	const packSummaryOf = (target: PackLinkTarget) => {
		const did = target.did as Did;

		const shared = sharedPackIn(data.emoji.catalog(did).value(), {
			did,
			rkey: target.rkey,
		});

		return shared ? { name: shared.pack.name } : undefined;
	};

	const foreignChannelOf = (did: string, skey: string) => {
		const entry = data.communities.value()?.find((view) => view.did === did);

		if (!entry) return undefined;

		const channel = data.space(entry).channelBySlug(skey);

		return {
			name: channel?.viewer.canRead ? channel.name : undefined,
			spaceName: entry.name,
			spaceIconSrc: entry.picture,
		};
	};

	const sources: RichEditorSources = {
		searchCustomEmoji: (query, limit) =>
			data.emoji.search(community()?.did, query, limit),
		customEmojiByName: (name) => {
			const current = community();
			const emoji = current ? data.emoji.find(current.did, name) : undefined;

			return emoji ? data.emoji.suggestion(emoji) : undefined;
		},
		resolveCustomEmoji: ({ uri }) => {
			const emoji = data.emoji.resolve(community()?.did, uri);

			return emoji ? data.emoji.suggestion(emoji) : undefined;
		},
		emojiUsage: () => session.usage(),
		onEmojiPick: (emoji) => session.recordEmoji(emoji),
		searchMembers: (query, limit) => {
			const members = memberMap();

			const allowed = (did: string) => {
				return !data.preferences.isBlocked(did);
			};

			if (query.startsWith("did:")) {
				const member = members.get(query);

				return member && allowed(query) ? [memberSuggestionOf(member)] : [];
			}

			if (!query) {
				const viewerDid = data.viewer.did;

				const senders = recentSenders(feed()?.messages() ?? [], {
					limit: Math.min(limit, RECENT_SENDER_LIMIT),
					include: (did) =>
						did !== viewerDid && members.has(did) && allowed(did),
				});

				return senders.flatMap((did) => {
					const member = members.get(did);

					return member ? [memberSuggestionOf(member)] : [];
				});
			}

			const candidates = [...members.values()].filter((member) =>
				allowed(member.actor.did),
			);

			return rankMembers(candidates, query, {
				name: (member) => displayNameOf(member.actor, member),
				handle: (member) => member.actor.handle,
			})
				.slice(0, limit)
				.map(memberSuggestionOf);
		},
		resolveMember: (did) => {
			const member = memberMap().get(did);

			return member ? memberSuggestionOf(member) : undefined;
		},
		resolveProfile: async (did) => {
			const { handle } = await data.source.getProfile(did as Did);

			if (!handle || handle === INVALID_HANDLE) return undefined;

			return { did, name: handle, handle };
		},
		roles: () =>
			[...roleMap().values()]
				.filter(isMentionableRole)
				.map((role) => ({ id: role.rkey, name: role.name, color: role.color })),
		channels: () => {
			const entries = displayOrder(
				space()?.channels.value() ?? [],
				space()?.categories.value(),
			).map((entry) => [channelSlug(entry), entry] as const);

			const categoryNames = new Map(
				(space()?.categories.value() ?? []).map((category) => [
					category.rkey,
					category.name,
				]),
			);

			const nameCounts = new Map<string, number>();

			for (const [, entry] of entries) {
				const key = entry.name.toLowerCase();

				nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
			}

			const channels = entries.map(([skey, entry]) => ({
				id: skey,
				name: entry.name,
				categoryLabel:
					entry.category && (nameCounts.get(entry.name.toLowerCase()) ?? 0) > 1
						? categoryNames.get(entry.category)
						: undefined,
				spaceUri: entry.space,
				kind:
					entry.type === "social.colibri.beta.channel.voice"
						? ("voice" as const)
						: ("text" as const),
			}));

			const threads = entries
				.filter(([, entry]) => entry.viewer.canRead !== false)
				.flatMap(([, entry]) =>
					(data.threadsOf(entry.space).value() ?? [])
						.filter(
							(thread) => !thread.closedAt && thread.viewer.canRead !== false,
						)
						.map((thread) => ({
							id: thread.space,
							name: thread.name,
							kind: "thread" as const,
							parentName: entry.name,
							uri: thread.space,
							spaceUri: thread.space,
						})),
				);

			return [...channels, ...threads];
		},
		resolveChannel: (id) => {
			const entry = channelMap().get(id);

			return entry ? { label: entry.name } : undefined;
		},
		resolveThreadLink: (uri) => {
			const thread = threadBySpace(uri);

			if (!thread || thread.community !== community()?.did) return undefined;

			const parent = space()
				?.channels.value()
				?.find((entry) => entry.space === thread.channel);

			return { label: thread.name, category: parent?.name };
		},
		matchLink: (uri) =>
			composerLinkMatch(uri, {
				space: community()?.did ?? "",
				threadChannel: (space) => threadBySpace(space)?.channel,
				pack: packSummaryOf,
				webtiles: isExperimentOn(data.preferences, WEBTILES_EXPERIMENT),
				channelName: (channel) => channelMap().get(channel)?.name,
				foreignChannel: foreignChannelOf,
				threadName: (channel, thread) => chat.threadNameIn?.(channel, thread),
			}),
		timeShortcut: true,
	};

	createEffect(
		on(
			() => options.channel,
			() => {
				setEditing(undefined);
				attachments.clear();
			},
			{ defer: true },
		),
	);

	const linkPreviewsByDefault = () => {
		return data.preferences.client().linkEmbedsByDefault;
	};

	const send = async (
		value: { text: string; facets: unknown[]; suppressedEmbeds?: string[] },
		sendOptions: { linkPreviews?: boolean } = {},
	) => {
		const current = feed();

		if (!current) return false;

		const { literals, ...payload } = fromComposerValue(
			value as Parameters<typeof fromComposerValue>[0],
		);

		if (!payload.text && !attachments.hasAttachments()) return false;

		const converted = data.emoji.withFacets(
			community()?.did,
			payload.text,
			payload.facets,
			literals,
		);

		payload.text = converted.text;
		payload.facets = converted.facets;

		const files = attachments.take();
		const parent = replyTo()?.rkey;

		const suppressedEmbeds = suppressedLinksFor(
			payload.facets,
			sendOptions.linkPreviews ?? linkPreviewsByDefault(),
			value.suppressedEmbeds,
		);

		setReplyTo(undefined);

		pinWhile(
			() => void current.send({ ...payload, parent, files, suppressedEmbeds }),
		);

		return true;
	};

	const saveEdit = async (value: {
		text: string;
		facets: unknown[];
		suppressedEmbeds?: string[];
	}) => {
		const target = editing();
		const current = feed();

		if (!target?.rkey || !current) return false;

		const payload = fromComposerValue(
			value as Parameters<typeof fromComposerValue>[0],
		);

		setEditing(undefined);

		if (desktop()) keepEditorFocus();

		const converted = data.emoji.withFacets(
			community()?.did,
			payload.text,
			payload.facets,
			payload.literals,
		);

		await current.edit(
			target.rkey,
			converted.text,
			converted.facets,
			value.suppressedEmbeds ?? [],
		);

		return true;
	};

	const typingUsers = createMemo(() =>
		(feed()?.typing() ?? [])
			.filter((did) => !data.preferences.isBlocked(did))
			.map((did) => {
				const author = authorForDid(did, directory());

				return {
					name: author?.name ?? nameOf(did),
					avatarSrc: author?.avatarSrc,
					seed: did,
					nameColor: author?.nameColor,
					roleColor: author?.role?.color,
				};
			}),
	);

	const editLast = () => {
		const viewer = data.viewer.did;

		const last = [...items()]
			.reverse()
			.find(
				(message) =>
					message.author === viewer &&
					message.state === "sent" &&
					!message.anchor &&
					!!message.rkey,
			);

		if (!last) return false;

		setReplyTo(undefined);
		setEditing(last);

		return true;
	};

	let lastTyping = 0;

	const onInput = (text: string) => {
		const current = feed();
		const now = Date.now();

		if (!current || now - lastTyping < 3000) return;
		if (!text.trim() || document.visibilityState !== "visible") return;

		lastTyping = now;
		data.typing(current.channel);
	};

	return {
		data,
		stack,
		options,
		community,
		view,
		thread: () => options.thread?.(),
		writable,
		rateLimited,
		canAttach,
		feed,
		items,
		seamAfter,
		seamLabel,
		unavailable,
		links,
		attachments,
		forwardPicker,
		media,
		reactionPicker,
		setEditor: (handle: RichEditorHandle) => {
			editor = handle;
		},
		onEditorKeyDown: (event: KeyboardEvent) => {
			if (!shell || !desktop() || !isActive() || modalOpen() || overlayOpen()) {
				return;
			}

			// Holding Enter to restore focus must not submit the draft on auto-repeat.
			if (
				event.repeat &&
				event.key === "Enter" &&
				!event.shiftKey &&
				!event.ctrlKey &&
				!event.altKey &&
				!event.metaKey &&
				!event.isComposing
			) {
				event.preventDefault();

				return;
			}

			if (editing() || replyTo() || attachments.hasAttachments() || !list) {
				return;
			}

			shell.shortcuts.dispatch(event, {
				"composer.focusHistory": list.focusHistory,
			});
		},
		focusComposer: () => {
			if (desktop()) editor?.focus();
		},
		platform,
		editLast,
		setMediaAnchor: (element: HTMLElement | undefined) => {
			mediaAnchor = element;
		},
		revealed,
		setAtBottom,
		savedPosition,
		chat,
		sources,
		replyTo,
		setReplyTo,
		editing,
		setEditing,
		muted,
		setMuted,
		nameOf,
		nameOfMessage,
		send,
		linkPreviewsByDefault,
		saveEdit,
		typingUsers,
		onInput,
		setList: (handle: MessageListHandle) => {
			list = handle;
		},
		laterRound,
		selection,
		deletedPing,
		setDeletedPing,
	};
};

export type Conversation = ReturnType<typeof createConversation>;

export const ConversationMessages = (props: {
	m: Conversation;
	header?: JSX.Element;
	platform?: "mobile" | "desktop";
}) => {
	const m = props.m;

	const mediaLinks = createMediaLinkRefresher({
		feed: m.feed,
		listMessages: (params) => m.data.source.listMessages(params),
	});

	return (
		<ChatContextProvider value={m.chat}>
			<MediaLinkContext.Provider value={mediaLinks}>
				<ChatRichTextProvider>
					<MessageList
						label={`Messages in ${m.options.label()}`}
						platform={props.platform ?? "mobile"}
						messages={m.items()}
						getKey={(message) => message.key}
						unreadAfter={(() => {
							const rkey = m.feed()?.unreadAfter();

							return rkey ? (m.data.nonceFor(rkey) ?? rkey) : undefined;
						})()}
						seamAfter={m.seamAfter()}
						seamLabel={m.seamLabel()}
						isOwnMessage={(message) => message.author === m.data.viewer.did}
						getAuthorName={(message) => m.nameOfMessage(message)}
						now={m.chat.now?.()}
						hasOlder={!m.revealed() || (m.feed()?.hasOlder() ?? false)}
						bottomInset={COMPOSER_TYPING_INSET}
						jumpLift={COMPOSER_TYPING_INSET - 4}
						loadingOlder={m.feed()?.loadingOlder() || !m.revealed()}
						onLoadOlder={() => m.feed()?.loadOlder()}
						hasNewer={m.feed()?.hasNewer() ?? false}
						loadingNewer={m.feed()?.loadingNewer() ?? false}
						onLoadNewer={() => m.feed()?.loadNewer()}
						onJumpToLatest={() => m.feed()?.jumpToLatest()}
						onJump={m.focusComposer}
						onAtBottomChange={m.setAtBottom}
						following={appVisible()}
						openAt={m.savedPosition.anchor}
						onPositionChange={m.savedPosition.save}
						ref={m.setList}
						header={props.header}
						empty={
							props.header ? undefined : (
								<div class="flex flex-1 flex-col items-center justify-center gap-1 px-8 text-center">
									<span class="text-base font-semibold">No messages yet</span>
									<span class="text-sm text-muted-foreground">
										{`Say hi in #${m.options.label()}.`}
									</span>
								</div>
							)
						}
					>
						{(entry) => (
							<MessageItem
								entry={entry}
								highlight={
									m.chat.replyingKey?.() === entry().message.key
										? "replying"
										: undefined
								}
							/>
						)}
					</MessageList>
					<m.links.LinkWarningOutlet />
					<m.forwardPicker.Sheet />
					<m.media.Sheet />
					<m.reactionPicker.Sheet />
					<m.selection.Sheets />
				</ChatRichTextProvider>
			</MediaLinkContext.Provider>
		</ChatContextProvider>
	);
};

export const ConversationComposer = (props: {
	m: Conversation;
	platform?: "mobile" | "desktop";
}) => {
	const m = props.m;

	const desktop = () => {
		return props.platform === "desktop";
	};

	const anchorMedia = (event: MouseEvent) => {
		return m.setMediaAnchor(
			event.currentTarget instanceof HTMLElement
				? event.currentTarget
				: undefined,
		);
	};

	const draftKey = () => {
		return m.feed()?.channel;
	};

	const mobileEdit = () => {
		return desktop() ? undefined : m.editing();
	};

	const draft = createComposerDraft({
		key: draftKey,
		paused: () => !!mobileEdit(),
		attachments: {
			files: () => m.attachments.items().map((item) => item.file),
			add: (files) => m.attachments.addFiles(files),
		},
	});

	let editor: RichEditorHandle | undefined;

	const editKey = (target: ChatMessage) => {
		const channel = draftKey();

		return channel && target.rkey
			? editDraftKey(channel, target.rkey)
			: undefined;
	};

	const editing = createMemo(() => {
		const target = mobileEdit();

		if (!target) return undefined;

		const key = editKey(target);

		const finish = () => {
			if (key) writeEditDraft(key, undefined);
		};

		return {
			value: editValueOf(target),
			onSave: async (value: Parameters<typeof m.saveEdit>[0]) => {
				const saved = await m.saveEdit(value);

				if (saved) finish();

				return saved;
			},
			onCancel: () => {
				finish();
				m.setEditing(undefined);
			},
			onEmptySubmit: () => setConfirmingDelete(true),
		};
	});

	const [confirmingDelete, setConfirmingDelete] = createSignal(false);

	const deleteEdited = () => {
		const target = mobileEdit();

		if (!target) return;

		editing()?.onCancel();
		m.chat.onDelete(target);
	};

	createEffect(
		on(editing, (edit) => {
			const target = mobileEdit();
			const key = target && editKey(target);
			const stored = key ? readEditDraft(key) : undefined;

			if (!edit || !stored) return;

			requestAnimationFrame(() => {
				if (editing() === edit) editor?.setValue(stored);
			});
		}),
	);

	const onChange = (value: RichText) => {
		const target = mobileEdit();

		if (!target) {
			draft.changed();

			return;
		}

		const key = editKey(target);

		if (key) writeEditDraft(key, value);
	};

	const showLinkPreviews = () => {
		return draft.linkPreviews() ?? m.linkPreviewsByDefault();
	};

	const [closedNoticeDismissed, setClosedNoticeDismissed] = createSignal(false);

	createEffect(
		on(
			() => m.thread()?.closedAt,
			() => setClosedNoticeDismissed(false),
			{ defer: true },
		),
	);

	const [slowDown, setSlowDown] = createSignal(false);

	const send = async (value: Parameters<typeof m.send>[0]) => {
		if (m.rateLimited()) {
			setSlowDown(true);

			return false;
		}

		const sent = await m.send(value, { linkPreviews: showLinkPreviews() });

		if (sent) draft.clear();

		return sent;
	};

	return (
		<Show when={m.view()}>
			<Show
				when={!m.selection.active()}
				fallback={<m.selection.Bar safeBottom={!desktop()} />}
			>
				<Composer
					platform={props.platform ?? "mobile"}
					safeBottom={!desktop()}
					onEditLast={desktop() ? m.editLast : undefined}
					onEditorKeyDown={m.onEditorKeyDown}
					onEscape={
						m.replyTo() || m.attachments.hasAttachments()
							? () => {
									m.setReplyTo(undefined);
									m.attachments.clear();
								}
							: undefined
					}
					channelName={m.options.label()}
					sources={m.sources}
					onSend={send}
					onInput={m.onInput}
					onChange={onChange}
					canAttach={m.canAttach()}
					onUpload={() => m.attachments.pick()}
					onPasteFiles={(files) => m.attachments.addFiles(files)}
					hasAttachments={m.attachments.hasAttachments()}
					onEmoji={(event) => {
						anchorMedia(event);
						m.media.toggleEmoji();
					}}
					emojiPanelOpen={m.media.panelOpen()}
					onGif={(event) => {
						anchorMedia(event);
						m.media.openGif();
					}}
					editorRef={(handle) => {
						editor = handle;
						m.setEditor(handle);
						draft.bind(handle);
					}}
					disabled={!m.writable()}
					limited={m.rateLimited()}
					disabledReason={
						m.thread()?.locked
							? LOCKED_THREAD_COPY
							: m.thread()
								? "You can't post in this thread."
								: "You can't post in this channel."
					}
					typing={
						<NameColorProvider
							overrideUserColors={
								m.community()?.overrideUserNameColors ?? false
							}
						>
							<TypingIndicator size="sm" users={m.typingUsers()} />
						</NameColorProvider>
					}
					top={
						<>
							<m.attachments.Tray />
							<ComposerBar
								open={!!m.thread()?.closedAt && !closedNoticeDismissed()}
								tone="info"
								kind="closed-thread"
								icon={<ArchiveDownMinimalisticIcon />}
								cancelLabel="Dismiss"
								onCancel={() => setClosedNoticeDismissed(true)}
							>
								{CLOSED_THREAD_COPY}
							</ComposerBar>
							<ComposerBar
								open={m.deletedPing()}
								tone="warning"
								kind="deleted-ping"
								icon={<TrashBinTrashIcon />}
								cancelLabel="Dismiss"
								onCancel={() => m.setDeletedPing(false)}
							>
								{DELETED_PING_COPY}
							</ComposerBar>
							<ReplyBar
								open={!!m.replyTo()}
								name={(() => {
									const target = m.replyTo();

									return target ? m.nameOfMessage(target) : "";
								})()}
								onCancel={() => m.setReplyTo(undefined)}
								onClick={() => {
									const target = m.replyTo();

									if (target?.rkey) m.chat.onJumpTo(target.rkey);
								}}
							/>
						</>
					}
					editing={editing()}
					linkPreviews={
						m.chat.linkEmbedsEnabled?.() === false
							? undefined
							: showLinkPreviews()
					}
					onLinkPreviewsChange={draft.setLinkPreviews}
				/>
			</Show>
			<ConfirmDialog
				open={confirmingDelete()}
				onOpenChange={setConfirmingDelete}
				title={DELETE_CONFIRM_COPY.title}
				description={DELETE_CONFIRM_COPY.description}
				confirmLabel={DELETE_CONFIRM_COPY.confirm}
				tone="destructive"
				onConfirm={deleteEdited}
			/>
			<SlowDownDialog open={slowDown()} onOpenChange={setSlowDown} />
		</Show>
	);
};

export const UNAVAILABLE_COPY = {
	space: {
		title: "This Space isn't available",
		description: "It may have been deleted, or you're no longer a member.",
	},
	channel: {
		title: "This channel doesn't exist anymore",
		description:
			"It may have been deleted, or you no longer have access to it.",
	},
	thread: {
		title: "This thread doesn't exist anymore",
		description: "It may have been deleted or moved.",
	},
	voiceChat: VOICE_CHAT_UNAVAILABLE,
} as const;

export const ConversationUnavailable = (props: {
	kind: keyof typeof UNAVAILABLE_COPY;
	voice?: boolean;
	actionLabel: string;
	onAction: () => void;
}) => {
	return (
		<StatusScreen
			tone={props.kind === "space" ? "destructive" : "neutral"}
			icon={
				props.kind === "space" ? (
					<DangerTriangleIcon />
				) : props.voice ? (
					<VolumeSmallIcon />
				) : (
					<ChatSquareDotsIcon />
				)
			}
			title={UNAVAILABLE_COPY[props.kind].title}
			description={UNAVAILABLE_COPY[props.kind].description}
			actions={
				<Button block variant="secondary" onClick={props.onAction}>
					{props.actionLabel}
				</Button>
			}
		/>
	);
};
