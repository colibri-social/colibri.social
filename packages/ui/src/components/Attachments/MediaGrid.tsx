import { createSignal, Index, type JSX, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { MediaTile } from "./MediaTile";
import type {
	MediaErrorHandler,
	MediaItem,
	MediaOpenInPlayer,
} from "./media-shared";

export { MediaTile } from "./MediaTile";
export {
	type GifSave,
	GifSaveProvider,
	type MediaErrorHandler,
	type MediaFit,
	type MediaItem,
	type MediaKind,
	type MediaOpenInPlayer,
	type MediaPlayerProgress,
	type MediaTileProps,
} from "./media-shared";

export type MediaGridProps = {
	items: MediaItem[];
	onOpen?: (index: number) => void;
	onMediaError?: MediaErrorHandler;
	onRetry?: (index: number) => void;
	onDownload?: (index: number) => void;
	onOpenInPlayer?: MediaOpenInPlayer;
	loading?: boolean;
	maxTiles?: number;
	class?: string;
	radiusClass?: string;
};

export type MediaGridSkeletonProps = {
	items?: Pick<MediaItem, "width" | "height">[];
	count?: number;
	class?: string;
	radiusClass?: string;
};

export const MEDIA_GRID_MAX_TILES = 10;
const FRAME_RATIO = "3 / 2";
const SINGLE_MAX_WIDTH = 416;
const SINGLE_MAX_HEIGHT = 320;
const SINGLE_MIN_ASPECT = 0.5;
const SINGLE_VIDEO_MIN_ASPECT = 0.6;
const SINGLE_MAX_ASPECT = 2.5;

const GROUPS: Record<number, number[]> = {
	1: [1],
	2: [2],
	3: [1, 2],
	4: [2, 2],
	5: [2, 3],
	6: [3, 3],
	7: [3, 4],
	8: [4, 4],
	9: [3, 3, 3],
	10: [4, 3, 3],
};

const clamp = (value: number, min: number, max: number) => {
	return Math.min(max, Math.max(min, value));
};

const aspectOf = (item: Pick<MediaItem, "width" | "height">) => {
	return item.width && item.height ? item.width / item.height : 4 / 3;
};

const groupInto = <T,>(items: T[], sizes: number[]) => {
	let taken = 0;

	return sizes.map((size) => {
		const group = items.slice(taken, taken + size);

		taken += size;

		return group;
	});
};

export const MediaGrid = (props: MediaGridProps) => {
	const max = () => {
		return Math.min(
			props.maxTiles ?? MEDIA_GRID_MAX_TILES,
			MEDIA_GRID_MAX_TILES,
		);
	};

	const shown = () => {
		return props.items.slice(0, max());
	};

	const overflow = () => {
		return Math.max(0, props.items.length - max());
	};

	const radius = () => {
		return props.radiusClass ?? "rounded-control-lg";
	};

	const groups = () => {
		return groupInto(
			shown().map((item, index) => ({ item, index })),
			GROUPS[shown().length] ?? [shown().length],
		);
	};

	const columns = () => {
		return shown().length === 3;
	};

	return (
		<Show
			when={shown().length > 1}
			fallback={
				<Show when={shown()[0]}>
					{(item) => {
						const [natural, setNatural] =
							createSignal<Pick<MediaItem, "width" | "height">>();

						const known = () => {
							return !!item().width && !!item().height;
						};

						const size = () => {
							return known() ? item() : (natural() ?? item());
						};

						const naturalAspect = () => {
							return aspectOf(size());
						};

						const wide = () => {
							return naturalAspect() > SINGLE_MAX_ASPECT;
						};

						const aspect = () => {
							return clamp(
								naturalAspect(),
								item().kind === "video"
									? SINGLE_VIDEO_MIN_ASPECT
									: SINGLE_MIN_ASPECT,
								SINGLE_MAX_ASPECT,
							);
						};

						const tileWidth = () => {
							const { width, height } = size();
							const limits = [SINGLE_MAX_WIDTH, SINGLE_MAX_HEIGHT * aspect()];

							if (width && height) limits.push(width, height * aspect());

							return Math.min(...limits);
						};

						const maxWidth = () => {
							return wide() && size().width
								? `${size().width}px`
								: `${tileWidth()}px`;
						};

						const tileStyle = (): JSX.CSSProperties => {
							if (!wide()) return { "aspect-ratio": String(aspect()) };

							return {
								"aspect-ratio": String(naturalAspect()),
								"min-height": `${tileWidth() / SINGLE_MAX_ASPECT}px`,
							};
						};

						return (
							<div
								data-media-grid=""
								data-media-wide={wide() ? "" : undefined}
								class={cx("w-full", props.class)}
								style={{ "max-width": maxWidth() }}
							>
								<MediaTile
									item={item()}
									index={0}
									fit="contain"
									loading={props.loading}
									onOpen={props.onOpen}
									onMediaError={props.onMediaError}
									onRetry={props.onRetry}
									onDownload={props.onDownload}
									onOpenInPlayer={props.onOpenInPlayer}
									onNaturalSize={known() ? undefined : setNatural}
									class={cx("w-full", radius())}
									style={tileStyle()}
								/>
							</div>
						);
					}}
				</Show>
			}
		>
			<div
				data-media-grid=""
				class={cx(
					"flex w-full gap-0.5 overflow-hidden",
					columns() ? "flex-row" : "flex-col",
					radius(),
					props.class,
				)}
				style={{
					"max-width": `${SINGLE_MAX_WIDTH}px`,
					"aspect-ratio": FRAME_RATIO,
				}}
			>
				<Index each={groups()}>
					{(group) => (
						<div
							class={cx(
								"flex min-h-0 min-w-0 flex-1 gap-0.5",
								columns() ? "flex-col" : "flex-row",
							)}
						>
							<Index each={group()}>
								{(tile) => (
									<MediaTile
										item={tile().item}
										index={tile().index}
										loading={props.loading}
										onOpen={props.onOpen}
										onMediaError={props.onMediaError}
										onRetry={props.onRetry}
										onDownload={props.onDownload}
										onOpenInPlayer={props.onOpenInPlayer}
										class="flex-1"
										overflow={
											overflow() > 0 && tile().index === max() - 1
												? overflow() + 1
												: undefined
										}
									/>
								)}
							</Index>
						</div>
					)}
				</Index>
			</div>
		</Show>
	);
};

export const MediaGridSkeleton = (props: MediaGridSkeletonProps) => {
	const items = (): MediaItem[] => {
		return (
			props.items ??
			Array.from({ length: props.count ?? 1 }, () => ({
				width: SINGLE_MAX_WIDTH,
				height: (SINGLE_MAX_WIDTH * 3) / 4,
			}))
		).map((item) => ({ ...item, src: "" }));
	};

	return (
		<MediaGrid
			items={items()}
			loading
			class={props.class}
			radiusClass={props.radiusClass}
		/>
	);
};
