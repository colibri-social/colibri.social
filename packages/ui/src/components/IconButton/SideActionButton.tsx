import { createContext, type JSX, Show, useContext } from "solid-js";
import { cx } from "../../utils/cx";
import { IconButton, iconButtonTouchTarget } from "./IconButton";
import { SideBacking } from "./SideBacking";

export type SideActionButtonProps = {
	label: string;
	icon: JSX.Element;
	onClick: () => void;
	dot?: boolean;
	pressed?: boolean;
	disabled?: boolean;
};

export type SideActionsPlacement = "start" | "end";

type SideActionsProps = {
	children: JSX.Element;
	placement?: SideActionsPlacement;
};

type SideActionsRenderer = (props: SideActionsProps) => JSX.Element;

const SideActionsContext = createContext<SideActionsRenderer>();

export const SideActionsProvider = SideActionsContext.Provider;

export const SideActions = (props: SideActionsProps) => {
	const Renderer = useContext(SideActionsContext);

	if (!Renderer) return null;

	return <Renderer placement={props.placement}>{props.children}</Renderer>;
};

const sideActionClass = cx(
	iconButtonTouchTarget,
	"m-0 size-11 rounded-full before:inset-0 before:rounded-full focus-visible:outline-offset-0 [&_svg]:size-6",
);

export const SideActionButton = (props: SideActionButtonProps) => {
	return (
		<span data-side-action="" class="relative inline-flex">
			<SideBacking />
			<IconButton
				variant="ghost"
				size="md"
				label={props.label}
				aria-pressed={props.pressed}
				icon={props.icon}
				disabled={props.disabled}
				onClick={() => props.onClick()}
				class={sideActionClass}
			/>
			<Show when={props.dot}>
				<span
					aria-hidden="true"
					data-side-action-dot=""
					class="pointer-events-none absolute top-1 right-1 size-2 rounded-full bg-foreground ring-2 ring-background"
				/>
			</Show>
		</span>
	);
};
