import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { GamepadIcon } from "@solar-icons/solid/bold/gamepad";
import { RefreshIcon } from "@solar-icons/solid/bold/refresh";
import { StopIcon } from "@solar-icons/solid/bold/stop";
import { cx } from "cva";
import { Show } from "solid-js";
import { embedSurface } from "../Attachments/shared";
import { Button } from "../Button/Button";
import { Skeleton, SkeletonText } from "../Skeleton/Skeleton";

const frameMaxWidth = "w-full max-w-[416px]";

export type WebtileCardProps = {
	name?: string;
	description?: string;
	banner?: string;
	icon?: string;
	color?: string;
	playing?: boolean;
	onPlay?: () => void;
	onStop?: () => void;
	frameHost?: (el: HTMLDivElement) => void;
	webtileWarning?: boolean;
	class?: string;
};

const WebtileWarning = (props: { class?: string }) => {
	return (
		<p
			data-webtile-leak-warning=""
			class={cx(
				"m-0 flex items-start gap-2 border-border px-3 py-2 text-xs leading-prose text-muted-foreground [&>svg]:mt-px [&>svg]:size-4 [&>svg]:shrink-0",
				props.class,
			)}
		>
			<DangerTriangleIcon aria-hidden="true" />
			<span>
				Webtiles are experimental. With your current runtime it may be possible
				that webtiles can send any data you enter to third-party services.
			</span>
		</p>
	);
};

export const WebtileCard = (props: WebtileCardProps) => {
	return (
		<div
			data-webtile-card=""
			class={cx(embedSurface, frameMaxWidth, "overflow-hidden", props.class)}
		>
			<Show
				when={props.playing}
				fallback={
					<>
						<div
							class="h-24 w-full overflow-hidden bg-secondary"
							style={{ "background-color": props.color }}
						>
							<Show when={props.banner}>
								{(src) => (
									<img src={src()} alt="" class="size-full object-cover" />
								)}
							</Show>
						</div>
						<div class="flex h-22 items-center gap-3 p-3">
							<span
								aria-hidden="true"
								class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary text-muted-foreground [&>svg]:size-6"
							>
								<Show when={props.icon} fallback={<GamepadIcon />}>
									{(src) => (
										<img src={src()} alt="" class="size-full object-cover" />
									)}
								</Show>
							</span>
							<span class="flex min-w-0 flex-1 flex-col gap-0.5">
								<span class="truncate text-sm font-semibold">{props.name}</span>
								<span class="line-clamp-2 text-sm text-muted-foreground">
									{props.description}
								</span>
							</span>
							<Button variant="secondary" onClick={() => props.onPlay?.()}>
								Start
							</Button>
						</div>
						<Show when={props.webtileWarning}>
							<WebtileWarning class="border-t" />
						</Show>
					</>
				}
			>
				<div class="flex items-center gap-2 border-b border-border py-1 pr-1 pl-3">
					<span class="min-w-0 flex-1 truncate text-sm font-semibold">
						{props.name}
					</span>
					<Button
						variant="tertiary"
						icon={<StopIcon />}
						onClick={() => props.onStop?.()}
					>
						Stop
					</Button>
				</div>
				<Show when={props.webtileWarning}>
					<WebtileWarning class="border-b" />
				</Show>
				<div ref={(el) => props.frameHost?.(el)} />
			</Show>
		</div>
	);
};

export type WebtileCardSkeletonProps = {
	leakWarning?: boolean;
	class?: string;
};

export const WebtileCardSkeleton = (props: WebtileCardSkeletonProps) => {
	return (
		<div
			aria-hidden="true"
			data-webtile-card-skeleton=""
			class={cx(embedSurface, frameMaxWidth, "overflow-hidden", props.class)}
		>
			<Skeleton class="block h-24 w-full rounded-none" />
			<div class="flex h-22 items-center gap-3 p-3">
				<Skeleton height={40} class="size-10 shrink-0 rounded-full" />
				<span class="flex min-w-0 flex-1 flex-col gap-1">
					<SkeletonText size="sm" width="50%" />
					<SkeletonText size="sm" width="80%" />
				</span>
				<Skeleton height={36} class="w-16 rounded-control" />
			</div>
			<Show when={props.leakWarning}>
				<WebtileWarning class="border-t" />
			</Show>
		</div>
	);
};

export type WebtileCardUnavailableReason = "missing" | "failed";

export const WEBTILE_UNAVAILABLE_COPY: Record<
	WebtileCardUnavailableReason,
	{ title: string; description: string }
> = {
	missing: {
		title: "This webtile isn't available",
		description: "Its owner may have deleted it.",
	},
	failed: {
		title: "This webtile couldn't load",
		description: "Check your connection and try again.",
	},
};

export type WebtileCardUnavailableProps = {
	reason: WebtileCardUnavailableReason;
	onRetry?: () => void;
	class?: string;
};

export const WebtileCardUnavailable = (props: WebtileCardUnavailableProps) => {
	const copy = () => {
		return WEBTILE_UNAVAILABLE_COPY[props.reason];
	};

	return (
		<div
			data-webtile-card-unavailable={props.reason}
			class={cx(
				embedSurface,
				"flex items-center gap-3 p-3 text-foreground",
				frameMaxWidth,
				props.class,
			)}
		>
			<span
				aria-hidden="true"
				class="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground [&>svg]:size-6"
			>
				<GamepadIcon />
			</span>
			<span class="flex min-w-0 flex-1 flex-col gap-0.5">
				<span class="text-sm font-semibold">{copy().title}</span>
				<span class="text-sm leading-prose text-muted-foreground">
					{copy().description}
				</span>
			</span>
			<Show
				when={
					props.reason === "failed" ||
					(props.reason === "missing" && props.onRetry)
				}
			>
				<Button
					variant="secondary"
					icon={<RefreshIcon />}
					onClick={() => props.onRetry?.()}
				>
					Reload
				</Button>
			</Show>
		</div>
	);
};
