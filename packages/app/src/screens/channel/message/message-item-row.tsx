import {
	HiddenMessage,
	MessageGestures,
	type MessageHighlight,
	MessageRow,
	ReactionBar,
	SwipeToReply,
} from "@colibri-social/ui";
import { Match, Show, Switch } from "solid-js";
import { viaLabel } from "../../../data/adapters/authors";
import { mentionsDid, mentionsRole } from "../../../data/adapters/facets";
import { paneInMotion } from "../../../data/interaction-idle";
import { useOptionalDesktopShell } from "../../../shell/desktop/context";
import { PrimaryBadge } from "../../profile/user-badges";
import { MessageAttachments } from "./MessageAttachments";
import { renderMessageBody, renderThreadCard } from "./message-item-body";
import { editingNow, renderToolbar } from "./message-item-menus";
import type { MessageItemParts } from "./message-item-parts";
import { isVisibleParent } from "./types";

const highlight = (item: MessageItemParts): MessageHighlight | undefined => {
	const { props, chat, message, own, collapsed } = item.state;

	if (item.actions.drawerOpen() || item.targets.linkDrawerOpen()) {
		return "menu";
	}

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

const attachmentsView = (item: MessageItemParts) => {
	const { chat, blueskyHost, message, author } = item.state;

	const { split, embeds, blueskyLinks, inviteLinks, packLinks, webtileUris } =
		item.links;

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
			webtileLinks={webtileUris()}
			platform={chat.platform?.()}
			onRemoveEmbed={item.previews.removeEmbed()}
			author={author()}
			timestamp={message().timestamp}
			locale={chat.locale}
			onExternalLink={chat.onExternalLink}
		/>
	);
};

export const renderRow = (item: MessageItemParts) => {
	const {
		props,
		chat,
		message,
		view,
		platform,
		desktop,
		author,
		bridged,
		profile,
		collapsed,
		reply,
		blocked,
		hidden,
		thread,
		reactable,
		setBlockedShown,
	} = item.state;

	const { menuOpen, contextOpen } = item.actions;
	const shell = useOptionalDesktopShell();

	const onKeyDown = (event: KeyboardEvent) => {
		if (!shell || !desktop() || event.target !== event.currentTarget) return;

		if (chat.editingKey?.() || menuOpen() || contextOpen()) return;

		const selection = chat.selection;

		if (selection?.active()) {
			const { rkey } = message();
			const { position } = props.entry();

			shell.shortcuts.dispatch(event, {
				"selection.toggle":
					rkey && item.state.selectable()
						? () => selection.toggle(rkey)
						: undefined,
				"selection.extendPrevious": () =>
					chat.onExtendSelection?.(position - 1),
				"selection.extendNext": () => chat.onExtendSelection?.(position + 1),
				"selection.move": selection.openPicker,
			});

			return;
		}

		shell.shortcuts.dispatch(event, {
			"message.reply": item.actions.replyAction(),
			"message.forward": item.actions.forwardAction(),
			"message.move": item.actions.selectAction(),
		});
	};

	const { showAttachments, attachmentContent } = item.links;

	const {
		reactions,
		renderReactionEmoji,
		renderTooltipReactionEmoji,
		react,
		openReactors,
		pickerAnchor,
		setPickerAnchor,
		releaseQuick,
	} = item.reactions;

	const body = () => {
		return renderMessageBody(item);
	};

	return (
		<MessageRow
			ref={item.targets.bindMessageRow}
			onKeyDown={onKeyDown}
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
				desktop() && (menuOpen() || contextOpen()) ? "menu" : highlight(item)
			}
			state={message().state}
			failedReason={message().failedReason}
			toolbar={renderToolbar(item)}
			toolbarOpen={menuOpen() || !!pickerAnchor()}
			onPointerLeave={releaseQuick}
			onFocusOut={(event) => {
				const next = event.relatedTarget as Node | null;
				const row = event.currentTarget;

				if (next && row.contains(next)) return;
				if (!row.matches(":hover")) releaseQuick();
			}}
			editing={editingNow(item)}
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
							chat.memberContextMenu?.(message().author, trigger, wrapperClass)
					: undefined
			}
			attachments={showAttachments() ? attachmentsView(item) : undefined}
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
						fallback={renderThreadCard(item)}
					>
						{(value) => {
							const Menu = chat.ThreadContextMenu as NonNullable<
								typeof chat.ThreadContextMenu
							>;

							return <Menu thread={value()}>{renderThreadCard(item)}</Menu>;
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
						<Show when={attachmentContent()}>{attachmentsView(item)}</Show>
					</HiddenMessage>
				</Match>
				<Match when={hidden()}>
					<HiddenMessage reason="moderator">
						{body()}
						<Show when={attachmentContent()}>{attachmentsView(item)}</Show>
					</HiddenMessage>
				</Match>
			</Switch>
		</MessageRow>
	);
};

export const renderMobileRow = (item: MessageItemParts) => {
	const {
		chat,
		message,
		selecting,
		canReply,
		sent,
		controls,
		reactable,
		writableOwn,
	} = item.state;

	return (
		<SwipeToReply
			enabled={
				!selecting() &&
				canReply() &&
				sent() &&
				controls().swipeLeftAction === "reply"
			}
			canSwipe={() => !paneInMotion()}
			onReply={() => chat.onReply(message())}
		>
			<MessageGestures
				longPress
				onLongPress={(event) => {
					if (!item.targets.openLinkDrawer(event)) item.actions.openDrawer();
				}}
				doubleTap={
					sent() &&
					controls().doubleTapEnabled &&
					(controls().doubleTapAction !== "react" || reactable())
				}
				doubleTapAction={controls().doubleTapAction}
				doubleTapEmoji={item.reactions.doubleTapReaction().emoji}
				canEdit={writableOwn()}
				canReply={canReply()}
				onReact={reactable() ? item.reactions.reactOnDoubleTap : undefined}
				onEdit={() => chat.onEdit(message())}
				onReply={() => chat.onReply(message())}
			>
				{renderRow(item)}
			</MessageGestures>
		</SwipeToReply>
	);
};
