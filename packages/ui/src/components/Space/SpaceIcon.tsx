import { Show } from "solid-js";
import { cx } from "../../utils/cx";
import { createImageRetry } from "../../utils/image-retry";
import { isStaticSource } from "../../utils/playback";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";

export type SpaceIconSize = 20 | 32 | 48 | 64;

export type SpaceIconProps = {
	name: string;
	src?: string;
	size?: SpaceIconSize;
	class?: string;
};

const sizeClass: Record<SpaceIconSize, string> = {
	20: "size-5 rounded-control-xs text-[10px]",
	32: "size-8 rounded-control-sm text-xs",
	48: "size-12 rounded-control text-base",
	64: "size-16 rounded-surface text-xl",
};

export const spaceInitials = (name: string) => {
	return name
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
		.join("");
};

export const SpaceIcon = (props: SpaceIconProps) => {
	const { failed, attempt, fail } = createImageRetry(() => props.src);

	return (
		<span
			data-space-icon=""
			class={cx(
				"relative flex shrink-0 items-center justify-center overflow-hidden bg-secondary font-bold text-muted-foreground select-none",
				sizeClass[props.size ?? 48],
				props.class,
			)}
		>
			<Show
				when={props.src && !failed() ? attempt() + 1 : undefined}
				keyed
				fallback={<span aria-hidden="true">{spaceInitials(props.name)}</span>}
			>
				{(key) => (
					<AnimatedImage
						src={props.src}
						animated={!isStaticSource(props.src)}
						playback="demand"
						data-space-icon-attempt={key}
						alt=""
						decoding="async"
						draggable={false}
						onError={fail}
						class="size-full object-cover"
					/>
				)}
			</Show>
		</span>
	);
};
