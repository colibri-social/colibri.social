import { For, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Skeleton, SkeletonText } from "../Skeleton/Skeleton";
import { BannerSkeleton, ChipSkeleton } from "../Skeleton/Skeletons";
import {
	SPACE_RAIL_METRICS,
	type SpaceRailPlatform,
	spaceRailDesktopEdgeFade,
} from "../SpaceRail/SpaceRail";
import type { ChannelPlatform } from "./ChannelRow";

export type ChannelRowSkeletonProps = {
	preview?: boolean;
	density?: "default" | "compact";
	platform?: ChannelPlatform;
	nameWidth?: number | string;
	class?: string;
};

export const ChannelRowSkeleton = (props: ChannelRowSkeletonProps) => {
	return (
		<div
			aria-hidden="true"
			data-channel-row-skeleton=""
			class={cx(
				"flex w-full flex-col justify-center gap-1 px-2 py-1.5",
				props.density === "compact" &&
					(props.platform === "desktop" ? "h-10" : "h-11"),
				props.class,
			)}
		>
			<span class="flex h-5 w-full items-center gap-2">
				<Skeleton width={16} height={16} class="shrink-0 rounded-[4px]" />
				<SkeletonText
					size="base"
					leading={20}
					width={props.nameWidth ?? "55%"}
				/>
			</span>
			<Show when={props.density !== "compact" && (props.preview ?? true)}>
				<SkeletonText size="xs" leading={16} width="80%" />
			</Show>
		</div>
	);
};

export type VoiceChannelRowSkeletonProps = {
	participants?: number;
	nameWidth?: number | string;
	class?: string;
};

export const VoiceChannelRowSkeleton = (
	props: VoiceChannelRowSkeletonProps,
) => {
	return (
		<div
			aria-hidden="true"
			data-voice-row-skeleton=""
			class={cx("flex w-full flex-col", props.class)}
		>
			<span class="flex h-8 w-full items-center gap-2 border-0 border-l-2 border-solid border-transparent p-1.5">
				<Skeleton width={16} height={16} class="shrink-0 rounded-[4px]" />
				<SkeletonText
					size="base"
					leading={20}
					width={props.nameWidth ?? "45%"}
				/>
			</span>
			<Show when={(props.participants ?? 0) > 0}>
				<span class="flex flex-col gap-1 border-0 border-l-2 border-solid border-transparent pt-1 pl-6">
					<For each={Array.from({ length: props.participants ?? 0 })}>
						{() => (
							<span class="flex items-center gap-2 p-1">
								<Skeleton
									width={24}
									height={24}
									class="shrink-0 rounded-full"
								/>
								<SkeletonText size="base" leading={20} width="40%" />
							</span>
						)}
					</For>
				</span>
			</Show>
		</div>
	);
};

export type CategorySkeletonProps = {
	rows?: number;
	preview?: boolean;
	density?: "default" | "compact";
	platform?: ChannelPlatform;
	class?: string;
};

export const CategoryHeaderSkeleton = (props: { class?: string }) => {
	return (
		<span
			aria-hidden="true"
			class={cx("flex w-full items-center gap-2 px-2 py-1", props.class)}
		>
			<Skeleton width={16} height={16} class="shrink-0 rounded-[4px]" />
			<SkeletonText size="sm" leading={20} width={96} />
		</span>
	);
};

export const CategorySkeleton = (props: CategorySkeletonProps) => {
	return (
		<div
			aria-hidden="true"
			data-category-skeleton=""
			data-density={props.density ?? "default"}
			class={cx(
				"flex w-full flex-col p-2",
				props.density === "compact" ? "gap-0" : "gap-2",
				props.class,
			)}
		>
			<CategoryHeaderSkeleton />
			<For each={Array.from({ length: props.rows ?? 3 })}>
				{() => (
					<ChannelRowSkeleton
						preview={props.preview}
						density={props.density}
						platform={props.platform}
					/>
				)}
			</For>
		</div>
	);
};

export type ChannelListHeaderSkeletonProps = {
	platform?: ChannelPlatform;
	class?: string;
};

export const ChannelListHeaderSkeleton = (
	props: ChannelListHeaderSkeletonProps,
) => {
	const desktop = () => {
		return props.platform === "desktop";
	};

	return (
		<div
			aria-hidden="true"
			data-channel-list-header-skeleton=""
			class={cx("flex w-full flex-col", props.class)}
		>
			<Show when={desktop()}>
				<span class="flex h-12 items-center px-4">
					<SkeletonText size="base" leading={24} width="50%" />
				</span>
			</Show>
			<BannerSkeleton ratio="space" />
			<div
				class={cx(
					"flex flex-col gap-2 p-4",
					desktop()
						? "border-0 border-b border-solid border-secondary"
						: "border-0 border-y border-solid border-secondary",
				)}
			>
				<Show when={!desktop()}>
					<SkeletonText size="xl" leading={28} width="60%" />
				</Show>
				<span class="flex gap-1">
					<ChipSkeleton width={104} />
					<ChipSkeleton width={140} />
				</span>
			</div>
		</div>
	);
};

export type SpaceRailSkeletonProps = {
	count?: number;
	leading?: boolean;
	platform?: SpaceRailPlatform;
	paddingTop?: number;
	class?: string;
};

export const SpaceRailSkeleton = (props: SpaceRailSkeletonProps) => {
	const metrics = () => {
		return SPACE_RAIL_METRICS[props.platform ?? "mobile"];
	};

	const tile = () => {
		return (
			<Skeleton
				class="rounded-control"
				width={metrics().icon}
				height={metrics().icon}
			/>
		);
	};

	return (
		<div
			aria-hidden="true"
			data-space-rail-skeleton=""
			data-platform={props.platform ?? "mobile"}
			class={cx(
				"flex h-full shrink-0 flex-col overflow-hidden pb-2",
				props.class,
			)}
			style={{
				width: `${metrics().width}px`,
				gap: `${metrics().gap}px`,
				"padding-top": `${props.paddingTop ?? metrics().paddingTop}px`,
				...(props.platform === "desktop" ? spaceRailDesktopEdgeFade : {}),
			}}
		>
			<Show when={props.leading ?? true}>
				<span class="flex shrink-0 flex-col items-center gap-2">
					<span
						data-rail-skeleton-leading=""
						class="flex shrink-0 justify-center"
						style={{ height: `${metrics().icon}px` }}
					>
						{tile()}
					</span>
					<span
						data-rail-skeleton-separator=""
						class="block h-px shrink-0 bg-popover"
						style={{ width: `${metrics().icon}px` }}
					/>
				</span>
			</Show>
			<For each={Array.from({ length: props.count ?? 5 })}>
				{() => (
					<span
						data-rail-skeleton-item=""
						class="flex shrink-0 justify-center"
						style={{ height: `${metrics().icon}px` }}
					>
						{tile()}
					</span>
				)}
			</For>
		</div>
	);
};
