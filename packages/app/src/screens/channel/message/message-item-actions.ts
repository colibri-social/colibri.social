import {
	copyMessageToClipboard,
	copyText,
	recordExplorerHref,
	toast,
	useShiftHeld,
} from "@colibri-social/ui";
import { createMemo, createSignal } from "solid-js";
import {
	gifOfAttachments,
	gifOfEmbed,
} from "../../../data/adapters/attachments";
import { openExternalUrl } from "../../../native/open-external";
import { whenOverlaysClosed } from "../forward/overlay-wait";
import type { MessageLinks } from "./message-item-links";
import type { MessageItemState } from "./message-item-state";

export type MessageActions = ReturnType<typeof createMessageActions>;

export const createMessageActions = (
	state: MessageItemState,
	links: MessageLinks,
) => {
	const {
		chat,
		message,
		view,
		sent,
		legacy,
		thread,
		selection,
		selectable,
		desktop,
		writableOwn,
		canReply,
		canModerate,
		hidden,
	} = state;

	const [drawerOpen, setDrawerOpen] = createSignal(false);
	const [drawerMounted, setDrawerMounted] = createSignal(false);

	const openDrawer = () => {
		setDrawerMounted(true);
		setDrawerOpen(true);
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

	const [menuOpen, setMenuOpen] = createSignal(false);
	const [contextOpen, setContextOpen] = createSignal(false);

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

	const replyAction = () => {
		return canReply() ? () => chat.onReply(message()) : undefined;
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

	const gif = createMemo(() => {
		const lone = links.loneLinkEmbed();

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

	return {
		drawerOpen,
		setDrawerOpen,
		drawerMounted,
		openDrawer,
		menuOpen,
		setMenuOpen,
		contextOpen,
		setContextOpen,
		copy,
		copyMessageLinkAction,
		forwardMessage,
		openThreadAction,
		selectAction,
		editAction,
		deleteAction,
		confirmingDelete,
		setConfirmingDelete,
		deleteMessage,
		confirmDeleteAction,
		forwardAction,
		retryAction,
		removeAction,
		replyAction,
		hideAction,
		confirmingHide,
		setConfirmingHide,
		confirmHideAction,
		unhideAction,
		gifAction,
		developer,
		copyAtUri,
		showInExplorer,
	};
};
