import {
	CustomEmojiImage,
	DEFAULT_QUICK_REACTIONS,
	Emoji,
	type EmojiPick,
} from "@colibri-social/ui";
import { createMemo, createSignal, untrack } from "solid-js";
import {
	customReactionResolver,
	foreignReactionEmoji,
	type ReactionEmoji,
	reactionFor,
	reactionShortcode,
	toReactions,
} from "../../../data/adapters/reactions";
import { whenOverlaysClosed } from "../forward/overlay-wait";
import { doubleTapReactionOf } from "./double-tap-reaction";
import type { MessageItemState } from "./message-item-state";

export type MessageReactions = ReturnType<typeof createMessageReactions>;

export const createMessageReactions = (
	state: MessageItemState,
	row: () => HTMLDivElement | undefined,
) => {
	const { chat, message, view, reactable } = state;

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
			(foreignReactionEmoji(reaction) ||
				!!chat.customEmojiUnavailable?.(reaction))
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

	const [reactorsEmoji, setReactorsEmoji] = createSignal<string>();
	const [reactorsMounted, setReactorsMounted] = createSignal(false);
	const [pickerAnchor, setPickerAnchor] = createSignal<HTMLElement>();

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
			const chip = row()?.querySelector<HTMLElement>(
				`[data-reaction="${CSS.escape(key)}"]`,
			);

			open({ id, name: custom.name, src: custom.src }, chip ?? fallback);
		});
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

	const toggleQuick = (emoji: string, uri?: string) => {
		const existing = reactions().find((reaction) => reaction.emoji === emoji);

		react(emoji, !existing?.mine, uri);
	};

	const doubleTapReaction = () => {
		return doubleTapReactionOf(chat.controls(), chat.customEmojiByUri);
	};

	const reactOnDoubleTap = () => {
		const { emoji, uri } = doubleTapReaction();

		toggleQuick(emoji, uri);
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

	return {
		resolveReactionEmoji,
		refreshReactionEmoji,
		reactionUnavailable,
		renderReactionEmoji,
		renderToolbarEmoji,
		renderQuickReactionEmoji,
		renderTooltipReactionEmoji,
		reactions,
		reactorsEmoji,
		setReactorsEmoji,
		reactorsMounted,
		pickerAnchor,
		setPickerAnchor,
		openReactors,
		openReactionEmoji,
		react,
		reactWithPick,
		toggleQuick,
		doubleTapReaction,
		reactOnDoubleTap,
		quickOrder,
		toggleToolbarQuick,
		releaseQuick,
		viewReactionsAction,
		drawerReactionsAction,
	};
};
