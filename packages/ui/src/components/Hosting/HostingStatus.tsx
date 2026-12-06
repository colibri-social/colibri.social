import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { Server2Icon } from "@solar-icons/solid/bold/server-2";
import { Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Button } from "../Button/Button";
import { CopyField } from "../CopyField/CopyField";
import { HostingPill, HostingStat } from "./parts";

export type HostingState = "colibri" | "connected" | "needsSignIn";

export type HostingStatusProps = {
	state: HostingState;
	spaceName: string;
	account: string;
	server: string;
	connectedBy?: string;
	connectedSince?: string;
	lastCheck?: string;
	expiredOn?: string;
	busy?: boolean;
	onSignIn?: () => void;
	onMove?: () => void;
	class?: string;
};

const title: Record<HostingState, string> = {
	colibri: "Hosted by Colibri",
	connected: "Hosted on your own account",
	needsSignIn: "Hosted on your own account",
};

export const HostingStatus = (props: HostingStatusProps) => {
	const own = () => {
		return props.state !== "colibri";
	};

	return (
		<section
			data-hosting-status={props.state}
			aria-labelledby="hosting-status-title"
			class={cx(
				"flex w-full flex-col gap-5 rounded-surface border border-border bg-card p-5",
				props.class,
			)}
		>
			<div class="flex items-start gap-4">
				<span
					aria-hidden="true"
					class="flex size-12 shrink-0 items-center justify-center rounded-control-lg bg-secondary text-muted-foreground [&>svg]:size-6"
				>
					<Server2Icon />
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
						<h2
							id="hosting-status-title"
							class="m-0 font-bold text-foreground text-lg"
						>
							{title[props.state]}
						</h2>
						<Show when={props.state === "colibri"}>
							<HostingPill tone="primary" label="Managed for you" />
						</Show>
						<Show when={props.state === "connected"}>
							<HostingPill tone="success" label="Connected" />
						</Show>
						<Show when={props.state === "needsSignIn"}>
							<HostingPill tone="warning" label="Needs sign-in" />
						</Show>
					</div>
					<p class="m-0 truncate text-muted-foreground text-sm">
						{props.account} · on {props.server}
					</p>
				</div>
			</div>
			<Show when={props.state === "needsSignIn"}>
				<div
					role="alert"
					class="flex gap-3 rounded-control border border-warning/40 bg-warning/10 p-4"
				>
					<DangerTriangleIcon
						aria-hidden="true"
						class="mt-0.5 size-5 shrink-0 text-warning"
					/>
					<div class="flex min-w-0 flex-col gap-1">
						<span class="font-semibold text-foreground text-sm">
							Sign in again to keep {props.spaceName} running
						</span>
						<span class="text-pretty text-foreground/85 text-sm leading-prose">
							Colibri lost access to {props.account}. People can still read the
							Space, but new messages and changes can't be saved until you sign
							in.
						</span>
					</div>
				</div>
			</Show>
			<Show
				when={own()}
				fallback={<CopyField label="Account" value={props.account} />}
			>
				<div class="flex flex-wrap gap-3">
					<Show when={props.connectedBy}>
						<HostingStat label="Connected by">@{props.connectedBy}</HostingStat>
					</Show>
					<Show when={props.connectedSince}>
						<HostingStat label="Since">{props.connectedSince}</HostingStat>
					</Show>
					<Show
						when={props.state === "needsSignIn"}
						fallback={
							<Show when={props.lastCheck}>
								<HostingStat label="Last check">{props.lastCheck}</HostingStat>
							</Show>
						}
					>
						<Show when={props.expiredOn}>
							<HostingStat label="Access expired">
								{props.expiredOn}
							</HostingStat>
						</Show>
					</Show>
				</div>
			</Show>
			<div class="flex flex-wrap gap-2">
				<Show when={own()}>
					<Button
						variant={props.state === "needsSignIn" ? "primary" : "secondary"}
						loading={props.busy}
						disabled={props.busy}
						onClick={() => props.onSignIn?.()}
					>
						{props.state === "needsSignIn"
							? `Sign in as ${props.account}`
							: "Sign in again"}
					</Button>
				</Show>
				<Show when={props.onMove}>
					<Button
						variant="secondary"
						disabled={props.busy}
						onClick={() => props.onMove?.()}
					>
						Move to another server
					</Button>
				</Show>
			</div>
		</section>
	);
};
