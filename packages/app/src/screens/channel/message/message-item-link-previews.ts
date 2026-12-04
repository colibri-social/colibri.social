import { createSignal } from "solid-js";
import { whenOverlaysClosed } from "../forward/overlay-wait";
import type { EmbedEditor } from "./chat-context";
import type { MessageLinks } from "./message-item-links";
import type { MessageItemState } from "./message-item-state";

export type MessageLinkPreviews = ReturnType<typeof createMessageLinkPreviews>;

export const createMessageLinkPreviews = (
	state: MessageItemState,
	links: MessageLinks,
) => {
	const { chat, message, sent, anchor, own } = state;
	const { suppression, embedUris } = links;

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

	return {
		embedEditor,
		hiddenByMe,
		embedLockedBy,
		previewsOpen,
		setPreviewsOpen,
		previewsMounted,
		previewSeed,
		saveEmbeds,
		linkPreviewsAction,
		removeEmbed,
	};
};
