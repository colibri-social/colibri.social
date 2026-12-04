import { DropdownMenu as KobalteDropdownMenu } from "@kobalte/core/dropdown-menu";
import { ChecklistIcon } from "@solar-icons/solid/bold/checklist";
import { CopyIcon } from "@solar-icons/solid/bold/copy";
import { CopyAddIcon } from "@solar-icons/solid/bold/copy-add";
import { EyeIcon } from "@solar-icons/solid/bold/eye";
import { ForbiddenCircleIcon } from "@solar-icons/solid/bold/forbidden-circle";
import { ForwardIcon } from "@solar-icons/solid/bold/forward";
import { GalleryDownloadIcon } from "@solar-icons/solid/bold/gallery-download";
import { HeartIcon } from "@solar-icons/solid/bold/heart";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { LinkMinimalisticIcon } from "@solar-icons/solid/bold/link-minimalistic";
import { LinkRoundIcon } from "@solar-icons/solid/bold/link-round";
import { PenIcon } from "@solar-icons/solid/bold/pen";
import { RefreshIcon } from "@solar-icons/solid/bold/refresh";
import { ReplyIcon } from "@solar-icons/solid/bold/reply";
import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { StarIcon } from "@solar-icons/solid/bold/star";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { For, type JSX, Show } from "solid-js";
import { ThreadIcon } from "../../icons/custom";
import { MenuEntryGroups } from "../DropdownMenu/DropdownMenu";
import { Emoji } from "../Emoji/Emoji";
import type { RenderEmoji } from "../MessageActions/ReactionBar";
import { ContextMenu, MenuItem, MenuSeparator } from "./Menu";
import { type DeveloperMenuActions, developerEntry } from "./menu-entries";

export type MessageMenuLink = {
	onCopy?: () => void;
	onOpen?: () => void;
};

export type MessageMenuImage = {
	kind?: "image" | "video";
	onCopy?: () => void;
	onDownload?: () => void;
};

export const downloadMediaLabel = (kind: MessageMenuImage["kind"]) => {
	return kind === "video" ? "Download video" : "Download image";
};

export const ImageMenuItems = (props: MessageMenuImage) => {
	return (
		<>
			<Show when={props.onCopy}>
				<MenuItem
					icon={<CopyAddIcon />}
					label="Copy image"
					onSelect={props.onCopy}
				/>
			</Show>
			<Show when={props.onDownload}>
				<MenuItem
					icon={<GalleryDownloadIcon />}
					label={downloadMediaLabel(props.kind)}
					onSelect={props.onDownload}
				/>
			</Show>
		</>
	);
};

export const hasImageActions = (image: MessageMenuImage | undefined) => {
	return !!(image?.onCopy || image?.onDownload);
};

export type MessageMenuGif = {
	saved: boolean;
	onToggle: () => void;
};

export type MessageMenuActions = DeveloperMenuActions & {
	onCopySelection?: () => void;
	onRetry?: () => void;
	quickReactions?: string[];
	renderEmoji?: RenderEmoji;
	onReact?: (emoji: string) => void;
	onAddReaction?: () => void;
	link?: MessageMenuLink;
	image?: MessageMenuImage;
	onEdit?: () => void;
	onReply?: () => void;
	onForward?: () => void;
	onOpenThread?: () => void;
	onSelect?: () => void;
	onCopyText?: () => void;
	onCopyMessageLink?: () => void;
	gif?: MessageMenuGif;
	onLinkPreviews?: () => void;
	onViewReactions?: () => void;
	onDelete?: () => void;
	hidden?: boolean;
	onHide?: () => void;
	onUnhide?: () => void;
};

export const MessageMenuItems = (props: MessageMenuActions) => {
	const developer = () => {
		return developerEntry(props);
	};

	const hasLink = () => {
		return !!(props.link?.onCopy || props.link?.onOpen);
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

	const hasUtility = () => {
		return !!(
			props.onCopyText ||
			props.onCopyMessageLink ||
			props.gif ||
			props.onLinkPreviews ||
			props.onViewReactions ||
			developer()
		);
	};

	const hideAction = () => {
		return props.hidden ? props.onUnhide : props.onHide;
	};

	const hasDanger = () => {
		return !!(props.onDelete || hideAction());
	};

	return (
		<>
			<Show when={props.onAddReaction}>
				<Show when={props.quickReactions?.length && props.onReact}>
					<KobalteDropdownMenu.Group
						aria-label="Quick reactions"
						class="flex justify-center gap-1 p-2"
					>
						<For each={props.quickReactions?.slice(0, 4)}>
							{(emoji) => (
								<KobalteDropdownMenu.Item
									aria-label={`React with ${emoji}`}
									onSelect={() => props.onReact?.(emoji)}
									class="flex size-11 cursor-pointer items-center justify-center rounded-control-sm bg-secondary outline-none select-none data-highlighted:bg-secondary-highlight"
								>
									{props.renderEmoji ? (
										props.renderEmoji(emoji)
									) : (
										<Emoji emoji={emoji} size={24} />
									)}
								</KobalteDropdownMenu.Item>
							)}
						</For>
					</KobalteDropdownMenu.Group>
				</Show>
				<MenuItem
					icon={<SmileCircleIcon />}
					label="Add Reaction"
					onSelect={props.onAddReaction}
				/>
				<Show
					when={
						props.onCopySelection ||
						hasLink() ||
						hasImageActions(props.image) ||
						hasPrimary() ||
						hasUtility() ||
						hasDanger()
					}
				>
					<MenuSeparator />
				</Show>
			</Show>
			<Show when={props.onCopySelection}>
				<MenuItem
					icon={<CopyIcon />}
					label="Copy"
					onSelect={props.onCopySelection}
				/>
				<Show
					when={
						hasLink() ||
						hasImageActions(props.image) ||
						hasPrimary() ||
						hasUtility() ||
						hasDanger()
					}
				>
					<MenuSeparator />
				</Show>
			</Show>
			<Show when={hasLink()}>
				<Show when={props.link?.onCopy}>
					<MenuItem
						icon={<LinkIcon />}
						label="Copy link"
						onSelect={props.link?.onCopy}
					/>
				</Show>
				<Show when={props.link?.onOpen}>
					<MenuItem
						icon={<LinkMinimalisticIcon />}
						label="Open link"
						onSelect={props.link?.onOpen}
					/>
				</Show>
				<Show
					when={
						hasImageActions(props.image) ||
						hasPrimary() ||
						hasUtility() ||
						hasDanger()
					}
				>
					<MenuSeparator />
				</Show>
			</Show>
			<Show when={hasImageActions(props.image)}>
				<ImageMenuItems {...(props.image ?? {})} />
				<Show when={hasPrimary() || hasUtility() || hasDanger()}>
					<MenuSeparator />
				</Show>
			</Show>
			<Show when={props.onRetry}>
				<MenuItem
					icon={<RefreshIcon />}
					label="Retry"
					onSelect={props.onRetry}
				/>
			</Show>
			<Show when={props.onEdit}>
				<MenuItem
					icon={<PenIcon />}
					label="Edit message"
					onSelect={props.onEdit}
				/>
			</Show>
			<Show when={props.onReply}>
				<MenuItem icon={<ReplyIcon />} label="Reply" onSelect={props.onReply} />
			</Show>
			<Show when={props.onForward}>
				<MenuItem
					icon={<ForwardIcon />}
					label="Forward"
					onSelect={props.onForward}
				/>
			</Show>
			<Show when={props.onOpenThread}>
				<MenuItem
					icon={<ThreadIcon />}
					label="Open thread"
					onSelect={props.onOpenThread}
				/>
			</Show>
			<Show when={props.onSelect}>
				<MenuItem
					icon={<ChecklistIcon />}
					label="Move messages"
					onSelect={props.onSelect}
				/>
			</Show>
			<Show when={hasPrimary() && (hasUtility() || hasDanger())}>
				<MenuSeparator />
			</Show>
			<Show when={props.onCopyText}>
				<MenuItem
					icon={<CopyIcon />}
					label="Copy text"
					onSelect={props.onCopyText}
				/>
			</Show>
			<Show when={props.onCopyMessageLink}>
				<MenuItem
					icon={<LinkRoundIcon />}
					label="Copy message link"
					onSelect={props.onCopyMessageLink}
				/>
			</Show>
			<Show when={props.gif}>
				{(gif) => (
					<MenuItem
						icon={<StarIcon class={gif().saved ? "text-warning" : undefined} />}
						label={gif().saved ? "Remove saved GIF" : "Save GIF"}
						onSelect={gif().onToggle}
					/>
				)}
			</Show>
			<Show when={props.onLinkPreviews}>
				<MenuItem
					icon={<LinkIcon />}
					label="Link previews"
					onSelect={props.onLinkPreviews}
				/>
			</Show>
			<Show when={props.onViewReactions}>
				<MenuItem
					icon={<HeartIcon />}
					label="View reactions"
					onSelect={props.onViewReactions}
				/>
			</Show>
			<Show when={developer()}>
				{(entry) => <MenuEntryGroups entries={[entry()]} />}
			</Show>
			<Show when={hasDanger() && (hasPrimary() || hasUtility())}>
				<MenuSeparator />
			</Show>
			<Show when={props.onDelete}>
				<MenuItem
					icon={<TrashBinTrashIcon />}
					label="Delete message"
					tone="destructive"
					onSelect={props.onDelete}
				/>
			</Show>
			<Show
				when={props.hidden}
				fallback={
					<Show when={props.onHide}>
						<MenuItem
							icon={<ForbiddenCircleIcon />}
							label="Hide message"
							tone="destructive"
							onSelect={props.onHide}
						/>
					</Show>
				}
			>
				<Show when={props.onUnhide}>
					<MenuItem
						icon={<EyeIcon />}
						label="Unhide message"
						onSelect={props.onUnhide}
					/>
				</Show>
			</Show>
		</>
	);
};

export type MessageContextMenuProps = MessageMenuActions & {
	disabled?: boolean;
	onOpenChange?: (open: boolean) => void;
	class?: string;
	children?: JSX.Element;
};

export type ImageContextMenuProps = MessageMenuImage & {
	disabled?: boolean;
	contentClass?: string;
	onOpenChange?: (open: boolean) => void;
	class?: string;
	children?: JSX.Element;
};

export const ImageContextMenu = (props: ImageContextMenuProps) => {
	return (
		<ContextMenu
			disabled={props.disabled || !hasImageActions(props)}
			clickThrough
			onOpenChange={props.onOpenChange}
			class={props.class}
			aria-label="Image options"
			contentClass={props.contentClass}
			menu={
				<ImageMenuItems onCopy={props.onCopy} onDownload={props.onDownload} />
			}
		>
			{props.children}
		</ContextMenu>
	);
};

export const MessageContextMenu = (props: MessageContextMenuProps) => {
	let openPickerOnClose = false;

	return (
		<ContextMenu
			disabled={props.disabled}
			clickThrough
			onOpenChange={(open) => {
				if (open) openPickerOnClose = false;

				props.onOpenChange?.(open);
			}}
			onCloseAutoFocus={(event) => {
				if (!openPickerOnClose) return;

				openPickerOnClose = false;
				event.preventDefault();
				props.onAddReaction?.();
			}}
			class={props.class}
			aria-label="Message options"
			menu={
				<MessageMenuItems
					{...props}
					onAddReaction={
						props.onAddReaction
							? () => {
									openPickerOnClose = true;
								}
							: undefined
					}
				/>
			}
		>
			{props.children}
		</ContextMenu>
	);
};
