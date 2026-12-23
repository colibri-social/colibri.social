import type { MessageView } from "@colibri-social/sdk";
import {
	DEFAULT_QUICK_REACTIONS,
	type MessageHighlight,
	type MessageListEntry,
	type MessageReply,
	useRichText,
} from "@colibri-social/ui";
import { type Accessor, createMemo, createSignal } from "solid-js";
import {
	type AuthorDirectory,
	toMessageAuthor,
} from "../../../data/adapters/authors";
import { sameTextValue, toTextValue } from "../../../data/adapters/facets";
import {
	blueskyClientOf,
	blueskyUrlRewriter,
} from "../../../data/bluesky-client";
import { useData } from "../../../data/store";
import { useChat } from "./chat-context";
import { replyEmoji, unknownProfile } from "./message-item-helpers";
import { replyParts } from "./reply-parts";
import {
	type ChatMessage,
	isDeletedParent,
	isHiddenMessage,
	isSelectableMessage,
	isVisibleParent,
} from "./types";

export type MessageItemProps = {
	entry: Accessor<MessageListEntry<ChatMessage>>;
	highlight?: MessageHighlight;
};

export type MessageItemState = ReturnType<typeof createMessageItemState>;

export const createMessageItemState = (props: MessageItemProps) => {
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
			(own() ? data.viewer : undefined) ??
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

	const openParent = (parent: MessageView) => {
		if (chat.onOpenParent) chat.onOpenParent(parent);
		else chat.onJumpTo(parent.rkey);
	};

	const hiddenReply = (parent: MessageView): MessageReply => {
		const ownParent = parent.author.did === chat.viewer();

		if (!ownParent && !chat.canModerate?.()) return { unavailable: true };

		const listed =
			ownParent || !data.preferences.hidesModerated(chat.community().did);

		return {
			hidden: true,
			onClick: listed ? () => openParent(parent) : undefined,
		};
	};

	const reply = createMemo((): MessageReply | undefined => {
		const parent = message().parent;

		if (isVisibleParent(parent)) {
			if (isHiddenMessage(parent)) return hiddenReply(parent);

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
				onClick: () => openParent(parent),
			};
		}

		if (isDeletedParent(parent)) return { unavailable: true };

		return undefined;
	});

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
		return isSelectableMessage(message());
	};

	const movedFrom = () => {
		const value = view();

		return value ? selection()?.movedFrom(value) : undefined;
	};

	const richText = useRichText();
	const bridgedRichText = { ...richText, plainUnresolvedMentions: true };

	const platform = () => {
		return chat.platform?.() ?? "mobile";
	};

	const desktop = () => {
		return platform() === "desktop";
	};

	const canReply = () => {
		return sent() && !anchor() && !legacy() && chat.canPost?.() !== false;
	};

	const canModerate = () => {
		return sent() && !!chat.canModerate?.() && !anchor();
	};

	return {
		props,
		chat,
		data,
		blueskyHost,
		message,
		view,
		sent,
		legacy,
		anchor,
		own,
		profile,
		author,
		bridged,
		text,
		setBlockedShown,
		blocked,
		collapsed,
		reply,
		frozen,
		reactable,
		quickReactions,
		writableOwn,
		thread,
		controls,
		now,
		hidden,
		selection,
		selecting,
		selectable,
		movedFrom,
		bridgedRichText,
		platform,
		desktop,
		canReply,
		canModerate,
	};
};
