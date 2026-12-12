import { ChecklistIcon } from "@solar-icons/solid/bold/checklist";
import { CopyIcon } from "@solar-icons/solid/bold/copy";
import { EyeIcon } from "@solar-icons/solid/bold/eye";
import { ForbiddenCircleIcon } from "@solar-icons/solid/bold/forbidden-circle";
import { ForwardIcon } from "@solar-icons/solid/bold/forward";
import { HeartIcon } from "@solar-icons/solid/bold/heart";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { LinkRoundIcon } from "@solar-icons/solid/bold/link-round";
import { PenIcon } from "@solar-icons/solid/bold/pen";
import { RefreshIcon } from "@solar-icons/solid/bold/refresh";
import { ReplyIcon } from "@solar-icons/solid/bold/reply";
import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { StarIcon } from "@solar-icons/solid/bold/star";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { ArrowLeftIcon } from "@solar-icons/solid/linear/arrow-left";
import {
	createEffect,
	createSignal,
	For,
	on,
	onCleanup,
	onMount,
	Show,
} from "solid-js";
import { ThreadIcon } from "../../icons/custom";
import type {
	MessageMenuGif,
	MessageMenuImage,
} from "../ContextMenu/MessageMenu";
import { DeveloperModeCard } from "../DeveloperMode/DeveloperModeCard";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { Emoji } from "../Emoji/Emoji";
import {
	type EmojiPick,
	EmojiPicker,
	type EmojiPickerProps,
} from "../EmojiPicker/EmojiPicker";
import { IconButton } from "../IconButton/IconButton";
import { DestructiveRow, ListGroup } from "../List/List";
import { ActionRow, QuickReaction } from "./ActionRow";
import { MediaActionRows } from "./MediaActionRows";
import type { RenderEmoji } from "./ReactionBar";

export { ActionRow, type ActionRowProps } from "./ActionRow";

const defaultRenderEmoji: RenderEmoji = (emoji) => {
	return <Emoji emoji={emoji} size={30} />;
};

export type MessageActionsDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	quickReactions?: string[];
	onReact?: (emoji: string) => void;
	onMoreReactions?: () => void;
	emojiPicker?: Omit<EmojiPickerProps, "platform" | "onPick" | "autofocus">;
	onEmojiPick?: (pick: EmojiPick) => void;
	renderEmoji?: RenderEmoji;
	reactLabel?: (emoji: string) => string;
	onRetry?: () => void;
	onEdit?: () => void;
	onReply?: () => void;
	onForward?: () => void;
	onOpenThread?: () => void;
	onSelect?: () => void;
	onCopyText?: () => void;
	onCopyMessageLink?: () => void;
	image?: MessageMenuImage;
	gif?: MessageMenuGif;
	onLinkPreviews?: () => void;
	onViewReactions?: () => void;
	hidden?: boolean;
	onHide?: () => void;
	onUnhide?: () => void;
	onDelete?: () => void;
	developer?: MessageDeveloperInfo;
	label?: string;
};

export type MessageDeveloperInfo = {
	atUri: string;
	explorerHref?: string;
	onCopy?: () => void;
};

export type MessageActionsView = "actions" | "reactions";

export const MessageActionsDrawer = (props: MessageActionsDrawerProps) => {
	const [view, setView] = createSignal<MessageActionsView>("actions");
	const [restoreFocus, setRestoreFocus] = createSignal(true);
	let freshInput = false;

	const markFresh = () => {
		freshInput = true;
	};

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (open) {
					freshInput = false;
					setRestoreFocus(true);
					setView("actions");
				}
			},
		),
	);

	onMount(() => {
		window.addEventListener("pointerdown", markFresh, true);
		window.addEventListener("keydown", markFresh, true);

		onCleanup(() => {
			window.removeEventListener("pointerdown", markFresh, true);
			window.removeEventListener("keydown", markFresh, true);
		});
	});

	const handleOpenChange = (next: boolean) => {
		if (!next && !freshInput) return;

		props.onOpenChange(next);
	};

	const run = (handler?: () => void) => {
		return () => {
			props.onOpenChange(false);
			handler?.();
		};
	};

	const handOff = (handler?: () => void) => {
		return () => {
			setRestoreFocus(false);
			run(handler)();
		};
	};

	const hasPrimary = () => {
		return !!(
			props.onRetry ||
			props.onEdit ||
			props.onReply ||
			props.onForward ||
			props.onOpenThread ||
			props.onSelect
		);
	};

	const canPickInPlace = () => {
		return !props.onMoreReactions && !!props.onReact;
	};

	const showMore = () => {
		return !!props.onMoreReactions || canPickInPlace();
	};

	const openMore = () => {
		if (props.onMoreReactions) {
			handOff(props.onMoreReactions)();

			return;
		}

		setView("reactions");
	};

	const pickReaction = (pick: EmojiPick) => {
		props.onOpenChange(false);

		if (props.onEmojiPick) {
			props.onEmojiPick(pick);

			return;
		}

		if (pick.kind === "unicode") props.onReact?.(pick.emoji);
	};

	const backToActions = (event: KeyboardEvent) => {
		if (view() !== "reactions") return;

		event.preventDefault();
		event.stopPropagation();
		setView("actions");
	};

	const hasUtility = () => {
		return !!(
			props.onCopyText ||
			props.onCopyMessageLink ||
			props.gif ||
			props.onLinkPreviews ||
			props.onViewReactions
		);
	};

	const hasModeration = () => {
		return !!(props.hidden ? props.onUnhide : props.onHide) || !!props.onDelete;
	};

	return (
		<Drawer
			open={props.open}
			onOpenChange={handleOpenChange}
			initialFocus="content"
			restoreFocus={restoreFocus()}
		>
			<DrawerContent
				aria-label={props.label ?? "Message actions"}
				onEscapeKeyDown={backToActions}
			>
				<Show when={view() === "reactions"}>
					<div data-reaction-picker="" class="flex flex-col gap-3">
						<div class="flex items-center gap-2">
							<IconButton
								variant="ghost"
								size="md"
								label="Back to message actions"
								icon={<ArrowLeftIcon />}
								onClick={() => setView("actions")}
								class="-ml-1.5 [&_svg]:size-5"
							/>
							<span class="text-base font-bold">Add a reaction</span>
						</div>
						<EmojiPicker
							{...props.emojiPicker}
							platform="mobile"
							onPick={(pick) => pickReaction(pick)}
						/>
					</div>
				</Show>
				<Show when={view() === "actions"}>
					<Show when={(props.quickReactions ?? []).length > 0 || showMore()}>
						<div data-quick-reactions="" class="flex items-center gap-2 py-0.5">
							<For each={props.quickReactions ?? []}>
								{(emoji) => (
									<QuickReaction
										label={props.reactLabel?.(emoji) ?? `React with ${emoji}`}
										onClick={run(() => props.onReact?.(emoji))}
									>
										{(props.renderEmoji ?? defaultRenderEmoji)(emoji)}
									</QuickReaction>
								)}
							</For>
							<Show when={showMore()}>
								<QuickReaction label="More reactions" onClick={openMore}>
									<SmileCircleIcon />
								</QuickReaction>
							</Show>
						</div>
					</Show>
					<Show when={hasPrimary()}>
						<ListGroup>
							<Show when={props.onRetry}>
								<ActionRow
									icon={<RefreshIcon />}
									label="Retry"
									onClick={run(props.onRetry)}
								/>
							</Show>
							<Show when={props.onEdit}>
								<ActionRow
									icon={<PenIcon />}
									label="Edit message"
									onClick={handOff(props.onEdit)}
								/>
							</Show>
							<Show when={props.onReply}>
								<ActionRow
									icon={<ReplyIcon />}
									label="Reply"
									onClick={handOff(props.onReply)}
								/>
							</Show>
							<Show when={props.onForward}>
								<ActionRow
									icon={<ForwardIcon />}
									label="Forward"
									onClick={handOff(props.onForward)}
								/>
							</Show>
							<Show when={props.onOpenThread}>
								<ActionRow
									icon={<ThreadIcon />}
									label="Open thread"
									onClick={handOff(props.onOpenThread)}
								/>
							</Show>
							<Show when={props.onSelect}>
								<ActionRow
									icon={<ChecklistIcon />}
									label="Move messages"
									onClick={run(props.onSelect)}
								/>
							</Show>
						</ListGroup>
					</Show>
					<MediaActionRows image={props.image} run={run} />
					<Show when={hasUtility()}>
						<ListGroup>
							<Show when={props.onCopyText}>
								<ActionRow
									icon={<CopyIcon />}
									label="Copy text"
									onClick={run(props.onCopyText)}
								/>
							</Show>
							<Show when={props.onCopyMessageLink}>
								<ActionRow
									icon={<LinkRoundIcon />}
									label="Copy message link"
									onClick={run(props.onCopyMessageLink)}
								/>
							</Show>
							<Show when={props.gif}>
								{(gif) => (
									<ActionRow
										icon={
											<StarIcon
												class={gif().saved ? "text-warning" : undefined}
											/>
										}
										label={gif().saved ? "Remove saved GIF" : "Save GIF"}
										onClick={run(gif().onToggle)}
									/>
								)}
							</Show>
							<Show when={props.onLinkPreviews}>
								<ActionRow
									icon={<LinkIcon />}
									label="Link previews"
									onClick={handOff(props.onLinkPreviews)}
								/>
							</Show>
							<Show when={props.onViewReactions}>
								<ActionRow
									icon={<HeartIcon />}
									label="Reactions"
									onClick={handOff(props.onViewReactions)}
								/>
							</Show>
						</ListGroup>
					</Show>
					<Show when={hasModeration()}>
						<ListGroup>
							<Show
								when={props.hidden}
								fallback={
									<Show when={props.onHide}>
										<DestructiveRow
											icon={<ForbiddenCircleIcon />}
											label="Hide message"
											onClick={handOff(props.onHide)}
										/>
									</Show>
								}
							>
								<Show when={props.onUnhide}>
									<ActionRow
										icon={<EyeIcon />}
										label="Unhide message"
										onClick={run(props.onUnhide)}
									/>
								</Show>
							</Show>
							<Show when={props.onDelete}>
								<DestructiveRow
									icon={<TrashBinTrashIcon />}
									label="Delete message"
									onClick={handOff(props.onDelete)}
								/>
							</Show>
						</ListGroup>
					</Show>
					<Show when={props.developer}>
						{(developer) => (
							<DeveloperModeCard
								copyLabel="Copy AT-URI"
								copyValue={developer().atUri}
								onCopy={developer().onCopy}
								explorerHref={developer().explorerHref}
							/>
						)}
					</Show>
				</Show>
			</DrawerContent>
		</Drawer>
	);
};
