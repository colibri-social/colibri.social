import { CloseIcon } from "@solar-icons/solid/bold/close";
import { CopyAddIcon } from "@solar-icons/solid/bold/copy-add";
import { GalleryDownloadIcon } from "@solar-icons/solid/bold/gallery-download";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { type Accessor, createSignal, onCleanup, Show } from "solid-js";
import { AnimatedDownloadIcon } from "../../icons/animated/navigation";
import { copyText } from "../../utils/clipboard";
import { cx } from "../../utils/cx";
import { formatMessageTime, type TimeInput } from "../../utils/time";
import type { MediaItem } from "../Attachments/MediaGrid";
import { iconButtonVariants } from "../IconButton/IconButton";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import { isVideo } from "./lightbox-media";
import type { LightboxProps } from "./lightbox-types";

type LightboxScrimsProps = {
	opacity: number;
	alt: string | undefined;
};

type LightboxChromeProps = Pick<
	LightboxProps,
	| "author"
	| "timestamp"
	| "now"
	| "locale"
	| "onCopyImage"
	| "onDownloadImage"
	| "onDownload"
	| "onShare"
	| "shareUrl"
> & {
	index: number;
	count: number;
	item: MediaItem | undefined;
	opacity: number;
	copied: boolean;
	share: (event: MouseEvent) => Promise<void>;
	closeRef: (element: HTMLButtonElement) => void;
	onClose: () => void;
};

const COPIED_MS = 1500;

const chromeButton = cx(
	iconButtonVariants({ variant: "ghost", size: "lg" }),
	"border-transparent text-white not-aria-disabled:hover:bg-white/10 hover:bg-white/10 data-pressed:bg-white/15",
	"in-data-side-column:size-11 in-data-side-column:rounded-full in-data-side-column:bg-black/40",
);

export const createLightboxShare = (
	props: Pick<LightboxProps, "onShare" | "shareUrl">,
	index: Accessor<number>,
) => {
	const [copied, setCopied] = createSignal(false);
	let copiedTimer: ReturnType<typeof setTimeout> | undefined;

	const shareTarget = () => {
		const url = props.shareUrl;

		if (!url) return undefined;

		return typeof url === "function" ? url(index()) : url;
	};

	const share = async (event: MouseEvent) => {
		if (props.onShare) {
			props.onShare(index());

			return;
		}

		const url = shareTarget();

		if (!url) return;
		if (!(await copyText(url, event.currentTarget as HTMLElement))) return;

		clearTimeout(copiedTimer);
		setCopied(true);
		copiedTimer = setTimeout(() => setCopied(false), COPIED_MS);
	};

	onCleanup(() => clearTimeout(copiedTimer));

	return { copied, share };
};

export const LightboxScrims = (props: LightboxScrimsProps) => {
	return (
		<>
			<div
				aria-hidden="true"
				data-lightbox-scrim="top"
				class="pointer-events-none absolute inset-x-0 top-0 h-[calc(var(--overlay-top,0px)+112px)] bg-[linear-gradient(to_bottom,rgb(0_0_0/0.6),rgb(0_0_0/0.3)_55%,rgb(0_0_0/0))]"
				style={{
					opacity: props.opacity,
					transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
				}}
			/>
			<Show when={props.alt}>
				<div
					aria-hidden="true"
					data-lightbox-scrim="bottom"
					class="pointer-events-none absolute inset-x-0 bottom-0 h-[calc(var(--safe-area-bottom,0px)+160px)] bg-[linear-gradient(to_top,rgb(0_0_0/0.65),rgb(0_0_0/0.3)_55%,rgb(0_0_0/0))]"
					style={{
						opacity: props.opacity,
						transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
					}}
				/>
			</Show>
		</>
	);
};

export const LightboxChrome = (props: LightboxChromeProps) => {
	return (
		<div
			data-lightbox-chrome=""
			class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 px-safe-offset-3 pt-overlay-offset-2 pb-6"
			style={{
				opacity: props.opacity,
				transition: `opacity calc(160ms * var(--motion-scale)) ease-out`,
			}}
		>
			<div class="pointer-events-auto flex min-w-0 flex-col justify-center gap-0.5 py-1.5">
				<Show when={props.author}>
					{(author) => (
						<span class="truncate text-sm font-semibold">{author().name}</span>
					)}
				</Show>
				<Show when={props.timestamp !== undefined}>
					<span class="truncate text-xs text-white/70">
						{formatMessageTime(
							props.timestamp as TimeInput,
							props.now,
							props.locale,
						)}
					</span>
				</Show>
			</div>
			<Show when={props.count > 1}>
				<span
					data-lightbox-counter=""
					class="pointer-events-auto absolute top-[calc(var(--overlay-top,0px)+14px)] left-1/2 -translate-x-1/2 rounded-control-xs bg-black/40 px-2 py-0.5 text-sm font-semibold tabular-nums"
				>
					{props.index + 1} / {props.count}
				</span>
			</Show>
			<div
				data-lightbox-actions=""
				class="pointer-events-auto flex shrink-0 items-center gap-1 in-data-side-column:absolute in-data-side-column:top-(--side-column-top,0px) in-data-side-column:right-[calc(var(--side-column-center,22px)-22px)] in-data-side-column:w-11 in-data-side-column:flex-col in-data-side-column:gap-2"
			>
				<Show when={props.onCopyImage && !isVideo(props.item)}>
					<Tooltip placement="bottom">
						<TooltipTrigger
							as="button"
							type="button"
							data-lightbox-copy-image=""
							aria-label="Copy image"
							class={chromeButton}
							onClick={() => props.onCopyImage?.(props.index)}
						>
							<CopyAddIcon />
						</TooltipTrigger>
						<TooltipContent>Copy image</TooltipContent>
					</Tooltip>
				</Show>
				<Show when={props.onDownloadImage && !isVideo(props.item)}>
					<Tooltip placement="bottom">
						<TooltipTrigger
							as="button"
							type="button"
							data-lightbox-download-image=""
							aria-label="Download image"
							class={chromeButton}
							onClick={() => props.onDownloadImage?.(props.index)}
						>
							<GalleryDownloadIcon />
						</TooltipTrigger>
						<TooltipContent>Download image</TooltipContent>
					</Tooltip>
				</Show>
				<Show
					when={
						!(props.onDownloadImage && !isVideo(props.item)) &&
						(props.onDownload || props.item?.downloadHref)
					}
				>
					<Tooltip placement="bottom">
						<Show
							when={props.onDownload}
							fallback={
								<TooltipTrigger
									as="a"
									href={props.item?.downloadHref}
									download={props.item?.name ?? ""}
									data-icon-host=""
									data-lightbox-download=""
									aria-label="Download"
									class={chromeButton}
								>
									<AnimatedDownloadIcon />
								</TooltipTrigger>
							}
						>
							{(download) => (
								<TooltipTrigger
									as="button"
									type="button"
									data-icon-host=""
									data-lightbox-download=""
									aria-label="Download"
									class={chromeButton}
									onClick={() => download()(props.index)}
								>
									<AnimatedDownloadIcon />
								</TooltipTrigger>
							)}
						</Show>
						<TooltipContent>Download</TooltipContent>
					</Tooltip>
				</Show>
				<Show when={props.onShare || props.shareUrl}>
					<Tooltip placement="bottom">
						<TooltipTrigger
							as="button"
							type="button"
							aria-label={props.copied ? "Link copied" : "Copy link"}
							class={chromeButton}
							onClick={(event) => void props.share(event)}
						>
							<LinkIcon />
						</TooltipTrigger>
						<TooltipContent>Copy link</TooltipContent>
					</Tooltip>
					<span
						role="status"
						class={cx(
							"text-xs font-semibold transition-opacity in-data-side-column:sr-only",
							props.copied ? "opacity-100" : "w-0 overflow-hidden opacity-0",
						)}
					>
						{props.copied ? "Copied" : ""}
					</span>
				</Show>
				<Tooltip placement="bottom">
					<TooltipTrigger
						as="button"
						ref={props.closeRef}
						type="button"
						aria-label="Close"
						class={cx(chromeButton, "in-data-side-column:order-first")}
						onClick={props.onClose}
					>
						<CloseIcon />
					</TooltipTrigger>
					<TooltipContent>Close</TooltipContent>
				</Tooltip>
			</div>
		</div>
	);
};
