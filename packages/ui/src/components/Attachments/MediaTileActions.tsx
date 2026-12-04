import { StarIcon } from "@solar-icons/solid/bold/star";
import { StarIcon as StarOutlineIcon } from "@solar-icons/solid/linear/star";
import { Show, useContext } from "solid-js";
import { AnimatedDownloadIcon } from "../../icons/animated/navigation";
import { cx } from "../../utils/cx";
import { GifSaveContext, kindLabel, type MediaItem } from "./media-shared";

const tileActionClass =
	"flex size-7 items-center justify-center rounded-control-sm bg-black/70 text-white outline-none hover:bg-black/80 focus-visible:opacity-100 focus-ring [&>svg]:size-4";

const downloadButtonClass = cx(
	tileActionClass,
	"opacity-0 group-hover/tile:opacity-100 pointer-coarse:hidden",
);

export const MediaTileActions = (props: {
	item: MediaItem;
	index: number;
	active: boolean;
	onDownload?: (index: number) => void;
}) => {
	const gifSave = useContext(GifSaveContext);

	const savable = () => {
		return !!gifSave && !!props.item.gif && props.active;
	};

	const gifSaved = () => {
		const gif = props.item.gif;

		return !!gif && !!gifSave?.saved(gif);
	};

	const toggleGif = (event: MouseEvent) => {
		const gif = props.item.gif;

		event.stopPropagation();

		if (gif) gifSave?.onToggle(gif, !gifSaved());
	};

	const downloadable = () => {
		return props.active && !!(props.onDownload || props.item.downloadHref);
	};

	const downloadLabel = () => {
		return `Download ${props.item.name ?? kindLabel(props.item.kind)}`;
	};

	return (
		<Show when={savable() || downloadable()}>
			<div class="absolute top-1.5 right-1.5 flex gap-1">
				<Show when={savable()}>
					<button
						type="button"
						aria-label={gifSaved() ? "Remove saved GIF" : "Save GIF"}
						aria-pressed={gifSaved()}
						data-gif-save=""
						class={cx(
							tileActionClass,
							"cursor-pointer border-0",
							gifSaved()
								? "opacity-100"
								: "opacity-0 group-hover/tile:opacity-100 pointer-coarse:opacity-70",
						)}
						onClick={toggleGif}
					>
						<Show when={gifSaved()} fallback={<StarOutlineIcon />}>
							<StarIcon class="text-warning" />
						</Show>
					</button>
				</Show>
				<Show when={downloadable()}>
					<Show
						when={props.onDownload}
						fallback={
							<a
								href={props.item.downloadHref}
								download={props.item.name ?? ""}
								aria-label={downloadLabel()}
								data-icon-host=""
								data-media-download=""
								class={downloadButtonClass}
							>
								<AnimatedDownloadIcon />
							</a>
						}
					>
						{(download) => (
							<button
								type="button"
								aria-label={downloadLabel()}
								data-icon-host=""
								data-media-download=""
								class={cx(downloadButtonClass, "cursor-pointer border-0")}
								onClick={() => download()(props.index)}
							>
								<AnimatedDownloadIcon />
							</button>
						)}
					</Show>
				</Show>
			</div>
		</Show>
	);
};
