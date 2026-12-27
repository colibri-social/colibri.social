import { type JSX, Show } from "solid-js";

export const CARD_CLASS =
	"not-content flex flex-col gap-4 rounded-lg border border-(--sl-color-gray-5) p-5";

export const CardButton = (props: {
	primary?: boolean;
	disabled?: boolean;
	onClick: () => void;
	children: JSX.Element;
}) => {
	return (
		<button
			type="button"
			disabled={props.disabled}
			onClick={() => props.onClick()}
			class="shrink-0 cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sl-color-text-accent) disabled:cursor-default disabled:opacity-60"
			classList={{
				"border-transparent bg-[#803fee] text-white hover:bg-[#6f31d9]":
					props.primary,
				"border-(--sl-color-gray-5) bg-transparent text-(--sl-color-white) hover:border-(--sl-color-gray-3)":
					!props.primary,
			}}
		>
			{props.children}
		</button>
	);
};

export const CardLink = (props: { href: string; children: JSX.Element }) => {
	return (
		<a href={props.href} class="text-(--sl-color-text-accent) underline">
			{props.children}
		</a>
	);
};

export const CardBody = (props: {
	title: JSX.Element;
	actions?: JSX.Element;
	footer?: JSX.Element;
	children?: JSX.Element;
}) => {
	return (
		<>
			<div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
				<div class="flex min-w-0 flex-col gap-1">
					<p class="font-semibold text-(--sl-color-white)">{props.title}</p>
					<p class="text-sm wrap-anywhere">{props.children}</p>
				</div>
				<div class="flex shrink-0 flex-wrap gap-2 empty:hidden">
					{props.actions}
				</div>
			</div>
			<Show when={props.footer}>
				<p class="border-t border-(--sl-color-gray-5) pt-4 text-sm wrap-anywhere">
					{props.footer}
				</p>
			</Show>
		</>
	);
};

export const CheckingSignIn = () => {
	return <p class="text-sm">Checking your sign-in...</p>;
};

export const ClaimCardPlaceholder = () => {
	return (
		<div class={CARD_CLASS}>
			<CheckingSignIn />
		</div>
	);
};
