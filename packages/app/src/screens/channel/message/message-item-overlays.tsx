import {
	ConfirmDialog,
	EmojiPickerPopover,
	LinkActionsDrawer,
	MessageActionsDrawer,
	ReactionsViewer,
} from "@colibri-social/ui";
import { Show } from "solid-js";
import { toReactionGroups } from "../../../data/adapters/reactions";
import type { mediaSession } from "../composer/media/session";
import { LinkPreviewsDialog } from "./link-previews";
import { DELETE_CONFIRM_COPY, HIDE_CONFIRM_COPY } from "./message-item-helpers";
import type { MessageItemParts } from "./message-item-parts";

export const renderMessageOverlays = (
	item: MessageItemParts,
	session: ReturnType<typeof mediaSession>,
) => {
	const {
		chat,
		message,
		view,
		own,
		platform,
		desktop,
		reactable,
		quickReactions,
		canModerate,
		hidden,
	} = item.state;

	const { embedsOn, embedUris } = item.links;
	const { targets, previews } = item;

	const {
		resolveReactionEmoji,
		refreshReactionEmoji,
		reactionUnavailable,
		renderQuickReactionEmoji,
		reactorsEmoji,
		setReactorsEmoji,
		reactorsMounted,
		pickerAnchor,
		setPickerAnchor,
		reactionEmojiId,
		react,
		reactWithPick,
		toggleQuick,
		drawerReactionsAction,
	} = item.reactions;

	const {
		drawerOpen,
		setDrawerOpen,
		drawerMounted,
		confirmingDelete,
		setConfirmingDelete,
		deleteMessage,
		confirmingHide,
		setConfirmingHide,
		replyAction,
		editAction,
		forwardAction,
		openThreadAction,
		selectAction,
		copy,
		copyMessageLinkAction,
		gifAction,
		removeAction,
		retryAction,
		confirmHideAction,
		unhideAction,
		developer,
	} = item.actions;

	const anchoredToRow = () => {
		return !!pickerAnchor() && pickerAnchor() === targets.messageRow();
	};

	return (
		<>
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
			<Show when={previews.previewsMounted()}>
				<LinkPreviewsDialog
					open={previews.previewsOpen()}
					onOpenChange={previews.setPreviewsOpen}
					platform={platform()}
					uris={embedUris()}
					hidden={previews.hiddenByMe()}
					staged={previews.previewSeed()}
					lockedBy={previews.embedLockedBy}
					enabled={embedsOn()}
					moderator={previews.embedEditor() === "moderator"}
					onSave={previews.saveEmbeds}
				/>
			</Show>
			<Show when={reactable() && pickerAnchor()} keyed>
				{(anchorElement) => (
					<EmojiPickerPopover
						open
						onOpenChange={(open) => {
							if (!open) setPickerAnchor(undefined);
						}}
						anchorElement={anchorElement}
						anchorOffset={anchoredToRow() ? targets.contextOffset() : undefined}
						placement={anchoredToRow() ? "bottom-start" : "bottom-end"}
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
					image={targets.imageActions()}
					gif={gifAction()}
					onLinkPreviews={previews.linkPreviewsAction()}
					onViewReactions={drawerReactionsAction()}
					onDelete={removeAction()}
					onRetry={retryAction()}
					hidden={hidden()}
					onHide={confirmHideAction()}
					onUnhide={unhideAction()}
					developer={developer()}
				/>
			</Show>
			<Show when={!desktop() && targets.pressedLink()}>
				{(anchorElement) => (
					<LinkActionsDrawer
						open={targets.linkDrawerOpen()}
						onOpenChange={targets.setLinkDrawerOpen}
						url={anchorElement().href}
						{...targets.pressedLinkActions()}
					/>
				)}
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
					customEmoji={(reaction) => {
						const id = reactionEmojiId(reaction.emoji);

						return id
							? chat.customEmojiDetails?.(id, () => setReactorsEmoji(undefined))
							: undefined;
					}}
					onOpenProfile={(reactor) => chat.onOpenProfile(reactor.id)}
				/>
			</Show>
		</>
	);
};
