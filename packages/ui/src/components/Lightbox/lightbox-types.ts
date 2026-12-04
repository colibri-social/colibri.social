import type { TimeInput } from "../../utils/time";
import type { MediaItem } from "../Attachments/MediaGrid";

export type LightboxAuthor = {
	name: string;
	avatarSrc?: string;
};

export type LightboxProps = {
	items: MediaItem[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	index?: number;
	defaultIndex?: number;
	onIndexChange?: (index: number) => void;
	getOriginElement?: (index: number) => HTMLElement | null | undefined;
	originRect?: DOMRect;
	author?: LightboxAuthor;
	timestamp?: TimeInput;
	now?: TimeInput;
	locale?: string;
	shareUrl?: string | ((index: number) => string);
	onShare?: (index: number) => void;
	onCopyImage?: (index: number) => void;
	onDownloadImage?: (index: number) => void;
	onDownload?: (index: number) => void;
	label?: string;
};
