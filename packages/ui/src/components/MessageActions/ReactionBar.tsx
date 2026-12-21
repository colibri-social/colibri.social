import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import {
	createEffect,
	createMemo,
	createSignal,
	For,
	type JSX,
	on,
	Show,
	splitProps,
} from "solid-js";
import { cx } from "../../utils/cx";
import { createLongPress } from "../../utils/gestures/long-press";
import { iconEffectClass } from "../../utils/icon-fx";
import { playKeyframes } from "../../utils/motion";
import { createRipple } from "../../utils/ripple";
import { Emoji } from "../Emoji/Emoji";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";

export type Reaction = {
	emoji: string;
	count: number;
	mine?: boolean;
	reactors?: string[];
	label?: string;
};

export type RenderEmoji = (emoji: string) => JSX.Element;

const defaultRenderEmoji: RenderEmoji = (emoji) => {
	return <Emoji emoji={emoji} size={16} />;
};

const defaultRenderTooltipEmoji: RenderEmoji = (emoji) => {
	return <Emoji emoji={emoji} size={40} />;
};

const EMOJI_POP: Keyframe[] = [
	{ transform: "scale(1)" },
	{ transform: "scale(1.3)", offset: 0.35 },
	{ transform: "scale(0.94)", offset: 0.7 },
	{ transform: "scale(1)" },
];

const listNames = (names: string[]) => {
	if (names.length <= 1) return names.join("");
	if (names.length === 2) return `${names[0]} and ${names[1]}`;

	return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
};

type ReactedByProps = {
	reactors: string[];
	count: number;
	label?: string;
	onShowOthers?: () => void;
};

const ReactedBy = (props: ReactedByProps) => {
	const shown = () => {
		return props.reactors.slice(0, 3);
	};

	const others = () => {
		return props.count - shown().length;
	};

	const othersText = () => {
		if (shown().length === 0) {
			return `${props.count} ${props.count === 1 ? "person" : "people"}`;
		}

		return `${others()} ${others() === 1 ? "other" : "others"}`;
	};

	const suffix = () => {
		return props.label ? ` reacted with :${props.label}:` : " reacted";
	};

	return (
		<Show when={others() > 0} fallback={`${listNames(shown())}${suffix()}`}>
			{listNames([...shown(), ""])}
			<Show when={props.onShowOthers} fallback={othersText()}>
				<button
					type="button"
					data-reaction-others=""
					onClick={() => props.onShowOthers?.()}
					class="cursor-pointer rounded-control-xs font-semibold text-primary-highlight underline decoration-primary-highlight/40 underline-offset-2 outline-none hover:decoration-primary-highlight focus-ring"
				>
					{othersText()}
				</button>
			</Show>
			{suffix()}
		</Show>
	);
};

export type ReactionChipProps = Reaction & {
	onToggle?: (emoji: string, mine: boolean) => void;
	onShowReactors?: (emoji: string) => void;
	renderEmoji?: RenderEmoji;
	renderTooltipEmoji?: RenderEmoji;
	disabled?: boolean;
	class?: string;
};

export const ReactionChip = (props: ReactionChipProps) => {
	const ripple = createRipple();
	let emojiElement: HTMLSpanElement | undefined;
	let countElement: HTMLSpanElement | undefined;
	const [tooltipOpen, setTooltipOpen] = createSignal(false);
	const mine = createMemo(() => !!props.mine);
	const count = createMemo(() => props.count);

	createEffect(
		on(
			mine,
			() =>
				playKeyframes(emojiElement, EMOJI_POP, {
					duration: 360,
					easing: "cubic-bezier(0.2, 0, 0, 1)",
				}),
			{ defer: true },
		),
	);

	createEffect(
		on(
			count,
			(count, previous) => {
				if (previous === undefined) return;

				const direction = count > previous ? 1 : -1;

				playKeyframes(
					countElement,
					[
						{ transform: `translateY(${direction * 60}%)`, opacity: 0 },
						{ transform: "translateY(0)", opacity: 1 },
					],
					{ duration: 200, easing: "cubic-bezier(0.2, 0, 0, 1)" },
				);
			},
			{ defer: true },
		),
	);

	const attach = (element: HTMLButtonElement) => {
		ripple(element);

		createLongPress(element, {
			enabled: () => !!props.onShowReactors && !props.disabled,
			onLongPress: () => props.onShowReactors?.(props.emoji),
		});
	};

	return (
		<Tooltip
			disabled={props.disabled}
			open={tooltipOpen()}
			onOpenChange={setTooltipOpen}
		>
			<TooltipTrigger
				as="button"
				ref={attach}
				type="button"
				data-reaction={props.emoji}
				data-mine={props.mine || undefined}
				aria-pressed={!!props.mine}
				aria-label={`${props.label ?? props.emoji} ${props.count}`}
				disabled={props.disabled}
				onClick={() => props.onToggle?.(props.emoji, !!props.mine)}
				class={cx(
					"ripple inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-control-sm border px-2 outline-none",
					"focus-ring disabled:cursor-not-allowed disabled:opacity-50",
					props.mine
						? "border-primary bg-[color-mix(in_srgb,var(--primary)_18%,transparent)] text-reaction-mine-foreground hover:bg-[color-mix(in_srgb,var(--primary)_26%,transparent)]"
						: "border-border bg-popover text-muted-foreground hover:bg-popover-highlight",
					props.class,
				)}
			>
				<span
					ref={emojiElement}
					aria-hidden="true"
					class="flex size-4 items-center justify-center [&>img]:size-4"
				>
					{(props.renderEmoji ?? defaultRenderEmoji)(props.emoji)}
				</span>
				<span
					aria-hidden="true"
					class="relative overflow-hidden text-sm font-semibold tabular-nums"
				>
					<span ref={countElement} class="block">
						{props.count}
					</span>
				</span>
			</TooltipTrigger>
			<TooltipContent class="flex max-w-80 items-center gap-3 px-3 py-2 text-sm">
				<span
					aria-hidden="true"
					data-reaction-tooltip-emoji=""
					class="flex size-10 shrink-0 items-center justify-center [&>img]:size-10"
				>
					{(props.renderTooltipEmoji ?? defaultRenderTooltipEmoji)(props.emoji)}
				</span>
				<span>
					<ReactedBy
						reactors={props.reactors ?? []}
						count={props.count}
						label={props.label}
						onShowOthers={
							props.onShowReactors
								? () => {
										setTooltipOpen(false);
										props.onShowReactors?.(props.emoji);
									}
								: undefined
						}
					/>
				</span>
			</TooltipContent>
		</Tooltip>
	);
};

export type AddReactionButtonProps = {
	label?: string;
	onClick?: (event: MouseEvent) => void;
	disabled?: boolean;
	class?: string;
};

export const AddReactionButton = (props: AddReactionButtonProps) => {
	const ripple = createRipple();

	return (
		<Tooltip disabled={props.disabled}>
			<TooltipTrigger
				as="button"
				ref={ripple}
				type="button"
				data-reaction-add=""
				data-icon-host=""
				aria-label={props.label ?? "Add reaction"}
				disabled={props.disabled}
				onClick={(event) => props.onClick?.(event)}
				class={cx(
					"ripple inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-control-sm border border-border bg-popover text-muted-foreground outline-none",
					"hover:bg-popover-highlight hover:text-foreground focus-ring",
					"disabled:cursor-not-allowed disabled:opacity-50",
					props.class,
				)}
			>
				<span class={iconEffectClass("wiggle", "press")}>
					<SmileCircleIcon class="size-4" />
				</span>
			</TooltipTrigger>
			<TooltipContent>{props.label ?? "Add reaction"}</TooltipContent>
		</Tooltip>
	);
};

export type ReactionBarProps = {
	reactions: Reaction[];
	onToggle?: (emoji: string, mine: boolean) => void;
	onAdd?: (event: MouseEvent) => void;
	onShowReactors?: (emoji: string) => void;
	renderEmoji?: RenderEmoji;
	renderTooltipEmoji?: RenderEmoji;
	addLabel?: string;
	disabled?: boolean;
	class?: string;
};

export const ReactionBar = (props: ReactionBarProps) => {
	const [local, rest] = splitProps(props, ["class", "reactions"]);

	return (
		<div
			data-reaction-bar=""
			class={cx("flex flex-wrap items-center gap-1", local.class)}
		>
			<For each={local.reactions.map((reaction) => reaction.emoji)}>
				{(emoji) => {
					const reaction = () => {
						return local.reactions.find((item) => item.emoji === emoji);
					};

					return (
						<ReactionChip
							emoji={emoji}
							count={reaction()?.count ?? 0}
							mine={reaction()?.mine}
							reactors={reaction()?.reactors}
							label={reaction()?.label}
							onToggle={rest.onToggle}
							onShowReactors={rest.onShowReactors}
							renderEmoji={rest.renderEmoji}
							renderTooltipEmoji={rest.renderTooltipEmoji}
							disabled={rest.disabled}
						/>
					);
				}}
			</For>
			<Show when={!rest.disabled}>
				<AddReactionButton label={rest.addLabel} onClick={rest.onAdd} />
			</Show>
		</div>
	);
};
