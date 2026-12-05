import {
	GifAutoplayContext,
	GifLoopContext,
	type MessageListEntry,
} from "@colibri-social/ui";
import { createMemo, Show } from "solid-js";
import {
	createMediaLinkRefresher,
	MediaLinkContext,
} from "../../data/media-link";
import type { MessageView } from "../../data/types";
import type { createConversation } from "../channel/conversation";
import {
	ChatContextProvider,
	ChatRichTextProvider,
} from "../channel/message/chat-context";
import { MessageItem } from "../channel/message/MessageItem";
import { type ChatMessage, toChatMessage } from "../channel/message/types";
import { anchorChat } from "../thread/thread-intro";

type Conversation = ReturnType<typeof createConversation>;

export const AnchorMessage = (props: {
	conversation: Conversation;
	message: MessageView | undefined;
}) => {
	const chat = anchorChat(
		props.conversation.chat,
		props.conversation.chat.onReact,
	);

	const links = createMediaLinkRefresher({
		feed: props.conversation.feed,
		listMessages: (params) => {
			return props.conversation.data.source.listMessages(params);
		},
	});

	const entry = createMemo<MessageListEntry<ChatMessage> | undefined>(() => {
		const view = props.message;

		if (!view) return undefined;

		const message: ChatMessage = {
			...toChatMessage(view, { key: `anchor:${view.rkey}` }),
			anchor: true,
		};

		return {
			message,
			key: message.key,
			position: 0,
			unreadStart: false,
			seamEnd: false,
			continuation: false,
			hasContinuation: false,
			newDay: false,
			last: true,
		};
	});

	const preferences = () => {
		return props.conversation.data.preferences.client();
	};

	return (
		<Show when={entry()}>
			{(current) => (
				<div data-thread-anchor="" class="-mx-4 flex flex-col">
					<ChatContextProvider value={chat}>
						<MediaLinkContext.Provider value={links}>
							<GifLoopContext.Provider value={() => preferences().gifLoopLimit}>
								<GifAutoplayContext.Provider
									value={() => preferences().autoplayGifs}
								>
									<ChatRichTextProvider>
										<MessageItem entry={current} />
									</ChatRichTextProvider>
								</GifAutoplayContext.Provider>
							</GifLoopContext.Provider>
						</MediaLinkContext.Provider>
					</ChatContextProvider>
				</div>
			)}
		</Show>
	);
};
