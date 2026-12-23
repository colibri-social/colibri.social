import { type JSX, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { createRipple } from "../../utils/ripple";
import { PendingBadge } from "../Badge/Badge";

export type ActionRowProps = {
	label: JSX.Element;
	icon?: JSX.Element;
	badge?: number;
	badgeLabel?: string;
	onClick?: (event: MouseEvent) => void;
	disabled?: boolean;
	class?: string;
};

export const ActionRow = (props: ActionRowProps) => {
	const ripple = createRipple();

	return (
		<button
			ref={ripple}
			type="button"
			disabled={props.disabled}
			onClick={(event) => props.onClick?.(event)}
			class={cx(
				"ripple flex h-10 mobile:h-11 w-full shrink-0 cursor-pointer items-center gap-2 px-3 text-left text-foreground outline-none",
				"hover:bg-secondary-highlight focus-ring-inset",
				"disabled:cursor-not-allowed disabled:opacity-50",
				props.class,
			)}
		>
			<Show when={props.icon}>
				<span class="flex size-6 shrink-0 items-center justify-center [&>svg]:size-6">
					{props.icon}
				</span>
			</Show>
			<span class="min-w-0 flex-1 truncate text-sm font-semibold">
				{props.label}
			</span>
			<PendingBadge count={props.badge} label={props.badgeLabel} />
		</button>
	);
};

export const QuickReaction = (props: {
	label: string;
	onClick: () => void;
	children: JSX.Element;
}) => {
	const ripple = createRipple();

	return (
		<button
			ref={ripple}
			type="button"
			aria-label={props.label}
			onClick={() => props.onClick()}
			class={cx(
				"ripple flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-control-lg bg-secondary text-muted-foreground outline-none",
				"hover:bg-secondary-highlight focus-ring-inset",
			)}
		>
			<span
				data-quick-reaction-glyph=""
				class="flex items-center justify-center [&>img]:size-6 [&>svg]:size-6"
			>
				{props.children}
			</span>
		</button>
	);
};
