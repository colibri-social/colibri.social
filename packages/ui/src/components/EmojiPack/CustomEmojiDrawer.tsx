import { Show } from "solid-js";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { AnchoredPicker } from "../EmojiPicker/EmojiPickerPopover";
import { focusContainingMessage } from "../Message/message-focus";
import { CustomEmojiSummary } from "./CustomEmojiSummary";

export type CustomEmojiDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	name: string;
	src: string;
	alt?: string;
	source?: string;
	handle?: string;
	packName?: string;
	followed?: boolean;
	onFollowChange?: (follow: boolean) => Promise<void> | void;
	onShowPack?: () => void;
	platform?: "mobile" | "desktop";
	anchorElement?: HTMLElement;
};

export const CustomEmojiDrawer = (props: CustomEmojiDrawerProps) => {
	const shortcode = () => {
		return `:${props.name}:`;
	};

	const desktop = () => {
		return props.platform === "desktop";
	};

	const body = () => {
		return (
			<div
				data-custom-emoji-drawer=""
				data-platform={desktop() ? "desktop" : "mobile"}
				class="flex min-w-0 flex-col"
			>
				<CustomEmojiSummary
					layout="stacked"
					resetKey={props.open}
					name={props.name}
					src={props.src}
					alt={props.alt}
					source={props.source}
					handle={props.handle}
					packName={props.packName}
					followed={props.followed}
					onFollowChange={props.onFollowChange}
					onShowPack={props.onShowPack}
				/>
			</div>
		);
	};

	return (
		<Show
			when={desktop()}
			fallback={
				<Drawer open={props.open} onOpenChange={props.onOpenChange}>
					<DrawerContent aria-label={shortcode()}>{body()}</DrawerContent>
				</Drawer>
			}
		>
			<AnchoredPicker
				platform="desktop"
				open={props.open}
				onOpenChange={props.onOpenChange}
				anchorElement={props.anchorElement}
				focusOnEscape={focusContainingMessage}
				placement="top"
				label={shortcode()}
				class="w-fit max-w-72 min-w-56 p-3"
			>
				{body()}
			</AnchoredPicker>
		</Show>
	);
};
