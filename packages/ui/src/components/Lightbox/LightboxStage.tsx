import { createSignal, For, type JSX, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { ImageContextMenu } from "../ContextMenu/MessageMenu";
import { Video } from "../Media/Video";
import { VideoPlayer } from "../Media/VideoPlayer";
import { VideoSource } from "../Media/VideoSource";
import { isVideo } from "./lightbox-media";
import type { LightboxPhase } from "./lightbox-transition";
import type { LightboxProps } from "./lightbox-types";

type LightboxStageProps = Pick<
	LightboxProps,
	"items" | "onCopyImage" | "onDownloadImage"
> & {
	index: number;
	phase: LightboxPhase;
	zoomed: boolean;
	zoomAnimating: boolean;
	pointerKind: string;
	nativeImageDrag: boolean;
	slideStyle: (offset: number) => JSX.CSSProperties;
	mediaStyle: (offset: number) => JSX.CSSProperties | undefined;
	rememberSize: (
		target: number,
		element: HTMLImageElement | HTMLVideoElement,
	) => void;
	bindStage: (element: HTMLDivElement) => void;
	onPointerDown: (event: PointerEvent) => void;
	onPointerMove: (event: PointerEvent) => void;
	onPointerUp: (event: PointerEvent) => void;
	onPointerCancel: (event: PointerEvent) => void;
	onDragStart: (event: DragEvent) => void;
};

export const LightboxStage = (props: LightboxStageProps) => {
	const [mediaMenuTarget, setMediaMenuTarget] = createSignal(false);

	const slides = () => {
		return props.phase === "open"
			? [-1, 0, 1].filter((offset) => props.items[props.index + offset])
			: [0];
	};

	return (
		<ImageContextMenu
			contentClass="z-[80]"
			disabled={
				!mediaMenuTarget() ||
				isVideo(props.items[props.index]) ||
				props.pointerKind !== "mouse"
			}
			onCopy={
				props.onCopyImage ? () => props.onCopyImage?.(props.index) : undefined
			}
			onDownload={
				props.onDownloadImage
					? () => props.onDownloadImage?.(props.index)
					: undefined
			}
		>
			<div
				ref={props.bindStage}
				data-lightbox-stage=""
				onContextMenu={(event) => {
					const target = event.target as Element | null;

					setMediaMenuTarget(!!target?.closest("[data-lightbox-media]"));
				}}
				class="absolute inset-0 isolate touch-none [clip-path:inset(var(--window-chrome-top,0px)_0_0_0)]"
				onPointerDown={props.onPointerDown}
				onPointerMove={props.onPointerMove}
				onPointerUp={props.onPointerUp}
				onPointerCancel={props.onPointerCancel}
				onDragStart={props.onDragStart}
			>
				<For each={slides()}>
					{(offset) => {
						const target = () => {
							return props.index + offset;
						};

						const entry = () => {
							return props.items[target()];
						};

						return (
							<div
								data-lightbox-slide={offset}
								class={cx(
									"absolute will-change-transform",
									offset === 0 && (props.zoomed || props.zoomAnimating)
										? "z-10 overflow-visible"
										: "overflow-hidden",
								)}
								style={props.slideStyle(offset)}
							>
								<Show
									when={isVideo(entry())}
									fallback={
										<AnimatedImage
											data-lightbox-media=""
											animated={entry()?.kind === "gif" ? true : undefined}
											play={offset === 0}
											playOnDemand="none"
											src={entry()?.src}
											alt={entry()?.alt ?? ""}
											draggable={offset === 0 && props.nativeImageDrag}
											onLoad={(event) =>
												props.rememberSize(target(), event.currentTarget)
											}
											class={cx(
												"block size-full object-cover",
												props.zoomed && offset === 0
													? "cursor-zoom-out"
													: "cursor-zoom-in",
											)}
											style={props.mediaStyle(offset)}
										/>
									}
								>
									<Show
										when={offset === 0}
										fallback={
											<Show
												when={entry()?.poster}
												fallback={
													<Video
														data-lightbox-media=""
														aria-label={
															entry()?.alt ?? entry()?.name ?? "Video"
														}
														tabindex={-1}
														muted
														playsinline
														preload="metadata"
														class="block size-full bg-black object-contain"
													>
														<VideoSource
															src={entry()?.src ?? ""}
															mimeType={entry()?.mimeType}
														/>
													</Video>
												}
											>
												{(poster) => (
													<img
														data-lightbox-media=""
														src={poster()}
														alt=""
														draggable={false}
														class="block size-full bg-black object-contain"
													/>
												)}
											</Show>
										}
									>
										<VideoPlayer
											src={entry()?.src ?? ""}
											mimeType={entry()?.mimeType}
											poster={entry()?.poster}
											label={entry()?.alt ?? entry()?.name ?? "Video"}
											handoff="viewer"
											interactive={props.phase === "open"}
											onReady={(video) => props.rememberSize(target(), video)}
											class="size-full"
										/>
									</Show>
								</Show>
							</div>
						);
					}}
				</For>
			</div>
		</ImageContextMenu>
	);
};
