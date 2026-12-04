import {
	hasImageActions,
	type MessageMenuImage,
} from "../ContextMenu/MessageMenu";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { MediaActionRows } from "../MessageActions/MediaActionRows";
import type { LightboxProps } from "./lightbox-types";

type LightboxActionsDrawerProps = Pick<
	LightboxProps,
	"onCopyImage" | "onDownloadImage" | "onDownload"
> & {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	index: number;
	video: boolean;
};

const bindIndex = (
	handler: ((index: number) => void) | undefined,
	index: number,
) => {
	return handler ? () => handler(index) : undefined;
};

const lightboxMediaActions = (
	props: Omit<LightboxActionsDrawerProps, "open" | "onOpenChange">,
): MessageMenuImage => {
	if (props.video) {
		return {
			kind: "video",
			onDownload: bindIndex(props.onDownload, props.index),
		};
	}

	return {
		onCopy: bindIndex(props.onCopyImage, props.index),
		onDownload: bindIndex(props.onDownloadImage, props.index),
	};
};

export const hasLightboxActions = (
	props: Pick<LightboxProps, "onCopyImage" | "onDownloadImage" | "onDownload">,
	index: number,
	video: boolean,
) => {
	return hasImageActions(lightboxMediaActions({ ...props, index, video }));
};

export const LightboxActionsDrawer = (props: LightboxActionsDrawerProps) => {
	const run = (handler?: () => void) => {
		return () => {
			props.onOpenChange(false);
			handler?.();
		};
	};

	return (
		<Drawer
			open={props.open}
			onOpenChange={props.onOpenChange}
			initialFocus="content"
		>
			<DrawerContent
				aria-label={props.video ? "Video actions" : "Image actions"}
				class="z-[80]"
				overlayClass="z-[80]"
			>
				<MediaActionRows image={lightboxMediaActions(props)} run={run} />
			</DrawerContent>
		</Drawer>
	);
};
