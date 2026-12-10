import {
	ForwardedMessage,
	formatMessageTime,
	MovedFromLine,
	RichTextProvider,
	RichTextRenderer,
	ThreadCard,
} from "@colibri-social/ui";
import { Show } from "solid-js";
import { formatAge } from "../../../data/adapters/time";
import { blueskyUrlRewriter } from "../../../data/bluesky-client";
import { handlerWhen } from "../../../screen/handler-when";
import { threadPreview } from "../../threads/thread-preview";
import { MediaWithLightbox, MessageAttachments } from "./MessageAttachments";
import { EMPTY_SPLIT } from "./message-item-helpers";
import type { MessageItemParts } from "./message-item-parts";

export const renderMessageBody = (item: MessageItemParts) => {
	const {
		chat,
		blueskyHost,
		text,
		bridged,
		bridgedRichText,
		platform,
		now,
		movedFrom,
		selecting,
	} = item.state;

	const {
		loneMediaLink,
		forward,
		forwardSource,
		forwardHasLinks,
		forwardLinks,
	} = item.links;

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
								webtileLinks={forwardLinks().webtileLinks}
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

const threadLastMessage = (item: MessageItemParts) => {
	const { chat, data, thread } = item.state;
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

export const renderThreadCard = (item: MessageItemParts) => {
	const { chat, thread, now, desktop, selecting } = item.state;

	return (
		<ThreadCard
			name={thread()?.name ?? ""}
			messageCount={thread()?.messageCount ?? 0}
			age={formatAge(thread()?.lastActivityAt ?? "", now())}
			lastMessage={threadLastMessage(item)}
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
