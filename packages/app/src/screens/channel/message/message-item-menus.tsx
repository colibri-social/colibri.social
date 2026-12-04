import {
	MessageContextMenu,
	MessageMenuItems,
	MessageToolbar,
	type RichText,
} from "@colibri-social/ui";
import type { JSX } from "solid-js";
import type { MessageItemParts } from "./message-item-parts";
import { editValueOf } from "./types";

const menuItems = (item: MessageItemParts) => {
	const { message, hidden } = item.state;
	const { previews, reactions, targets } = item;

	const {
		editAction,
		replyAction,
		forwardMessage,
		openThreadAction,
		selectAction,
		copy,
		copyMessageLinkAction,
		gifAction,
		developer,
		copyAtUri,
		showInExplorer,
		confirmDeleteAction,
		confirmHideAction,
		unhideAction,
	} = item.actions;

	return (
		<MessageMenuItems
			onEdit={editAction()}
			onReply={replyAction()}
			onForward={forwardMessage}
			onOpenThread={openThreadAction()}
			onSelect={selectAction()}
			onCopyText={message().text ? copy : undefined}
			onCopyMessageLink={copyMessageLinkAction()}
			image={targets.imageActions()}
			gif={gifAction()}
			onLinkPreviews={previews.linkPreviewsAction()}
			onViewReactions={reactions.viewReactionsAction()}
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

export const editingNow = (item: MessageItemParts) => {
	const { chat, message, desktop } = item.state;
	const { confirmDeleteAction } = item.actions;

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

export const renderToolbar = (item: MessageItemParts) => {
	const { message, own, sent, desktop, selecting, reactable } = item.state;

	const {
		quickOrder,
		renderToolbarEmoji,
		toggleToolbarQuick,
		setPickerAnchor,
	} = item.reactions;

	const {
		editAction,
		replyAction,
		forwardMessage,
		openThreadAction,
		copy,
		selectAction,
		hideAction,
		deleteAction,
		menuOpen,
		setMenuOpen,
	} = item.actions;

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
			menu={menuItems(item)}
			menuOpen={menuOpen()}
			onMenuOpenChange={setMenuOpen}
		/>
	) : undefined;
};

export const renderDesktopRow = (
	item: MessageItemParts,
	row: () => JSX.Element,
) => {
	const { message, hidden, reactable, quickReactions } = item.state;
	const { previews, reactions, targets } = item;

	const {
		setContextOpen,
		editAction,
		replyAction,
		forwardAction,
		openThreadAction,
		selectAction,
		copy,
		copyMessageLinkAction,
		gifAction,
		developer,
		copyAtUri,
		showInExplorer,
		removeAction,
		retryAction,
		confirmHideAction,
		unhideAction,
	} = item.actions;

	return (
		<MessageContextMenu
			disabled={!!editingNow(item)}
			onOpenChange={(open) => {
				setContextOpen(open);
				targets.onMenuOpenChange(open);
			}}
			quickReactions={quickReactions()}
			renderEmoji={reactions.renderQuickReactionEmoji}
			onReact={reactions.toggleQuick}
			onCopySelection={targets.copySelectionAction()}
			link={targets.linkActions()}
			image={targets.imageActions()}
			onAddReaction={
				reactable()
					? () => reactions.setPickerAnchor(targets.messageRow())
					: undefined
			}
			onEdit={editAction()}
			onReply={replyAction()}
			onForward={forwardAction()}
			onOpenThread={openThreadAction()}
			onSelect={selectAction()}
			onCopyText={message().text ? copy : undefined}
			onCopyMessageLink={copyMessageLinkAction()}
			gif={gifAction()}
			onLinkPreviews={previews.linkPreviewsAction()}
			onViewReactions={reactions.viewReactionsAction()}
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
