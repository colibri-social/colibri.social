import { createContext, type JSX } from "solid-js";
import { cx } from "../../utils/cx";
import type { Gif } from "../GifPicker/GifPicker";

export type MediaKind = "image" | "video" | "gif";

export type MediaItem = {
	src: string;
	width?: number;
	height?: number;
	alt?: string;
	name?: string;
	kind?: MediaKind;
	mimeType?: string;
	poster?: string;
	duration?: string;
	spoiler?: boolean;
	previewSrc?: string;
	downloadHref?: string;
	progress?: number;
	gif?: Gif;
};

export type GifSave = {
	saved: (gif: Gif) => boolean;
	onToggle: (gif: Gif, save: boolean) => void;
};

export type MediaFit = "cover" | "contain";

export type MediaTileProps = {
	item: MediaItem;
	index: number;
	fit?: MediaFit;
	overflow?: number;
	loading?: boolean;
	onOpen?: (index: number) => void;
	onMediaError?: MediaErrorHandler;
	onRetry?: (index: number) => void;
	onDownload?: (index: number) => void;
	onOpenInPlayer?: MediaOpenInPlayer;
	onNaturalSize?: (size: { width: number; height: number }) => void;
	class?: string;
	style?: JSX.CSSProperties;
};

export type MediaErrorHandler = (index: number) => unknown;

export type MediaPlayerProgress = (fraction: number | undefined) => void;

export type MediaOpenInPlayer = (
	index: number,
	progress: MediaPlayerProgress,
) => unknown;

export const GifSaveContext = createContext<GifSave>();

export const GifSaveProvider = (props: {
	value: GifSave;
	children: JSX.Element;
}) => {
	return (
		<GifSaveContext.Provider value={props.value}>
			{props.children}
		</GifSaveContext.Provider>
	);
};

export const kindLabel = (kind: MediaKind | undefined) => {
	return kind === "video" ? "video" : kind === "gif" ? "GIF" : "image";
};

export const MediaPill = (props: { children: JSX.Element; class?: string }) => {
	return (
		<span
			aria-hidden="true"
			class={cx(
				"pointer-events-none absolute rounded-badge bg-black/70 px-1.5 py-0.5 text-xs font-semibold text-white",
				props.class,
			)}
		>
			{props.children}
		</span>
	);
};
