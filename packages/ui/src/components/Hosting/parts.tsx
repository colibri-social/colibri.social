import { type JSX, Show } from "solid-js";
import { cx } from "../../utils/cx";

type HostingPillTone = "success" | "warning" | "primary";

export const HostingPill = (props: {
	tone: HostingPillTone;
	label: string;
}) => {
	return (
		<span
			data-hosting-pill={props.tone}
			class={cx(
				"inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-badge px-2 font-semibold text-xs",
				props.tone === "success" && "bg-success/15 text-success",
				props.tone === "warning" && "bg-warning/15 text-warning",
				props.tone === "primary" && "bg-primary/18 text-primary-highlight",
			)}
		>
			<Show when={props.tone !== "primary"}>
				<span aria-hidden="true" class="size-1.5 rounded-full bg-current" />
			</Show>
			{props.label}
		</span>
	);
};

export const HostingStat = (props: {
	label: string;
	children: JSX.Element;
}) => {
	return (
		<div class="flex min-w-0 flex-1 basis-32 flex-col gap-1 rounded-control bg-secondary px-4 py-3">
			<span class="text-muted-foreground text-sm">{props.label}</span>
			<span class="truncate font-semibold text-foreground text-sm">
				{props.children}
			</span>
		</div>
	);
};
