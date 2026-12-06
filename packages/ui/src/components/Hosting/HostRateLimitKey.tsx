import { DangerTriangleIcon } from "@solar-icons/solid/bold/danger-triangle";
import { KeyIcon } from "@solar-icons/solid/bold/key";
import { createEffect, createSignal, Match, Show, Switch } from "solid-js";
import { cx } from "../../utils/cx";
import { Button } from "../Button/Button";
import { TextField } from "../TextField/TextField";
import { HostingPill, HostingStat } from "./parts";

export type RateLimitKeyState = "none" | "active" | "rejected";

export type RateLimitKeyFailure =
	| "keyRejected"
	| "rateLimitsOff"
	| "unreachable"
	| "failed";

export type HostRateLimitKeyProps = {
	state: RateLimitKeyState;
	spaceName: string;
	server: string;
	addedBy?: string;
	addedOn?: string;
	rejectedOn?: string;
	editing: boolean;
	busy?: boolean;
	failure?: RateLimitKeyFailure;
	onEdit: () => void;
	onCancel: () => void;
	onSave: (key: string) => void;
	onRemove: () => void;
	class?: string;
};

export const RATE_LIMIT_KEY_MAX_LENGTH = 512;

export const rateLimitKeyFailureMessage = (
	failure: RateLimitKeyFailure,
	server: string,
	spaceName: string,
): string => {
	switch (failure) {
		case "keyRejected":
			return `${server} didn't accept this key. Check that it matches PDS_RATE_LIMIT_BYPASS_KEY and that the server restarted after you set it.`;
		case "rateLimitsOff":
			return `${server} has rate limits turned off, so ${spaceName} doesn't need a key.`;
		case "unreachable":
			return `Colibri couldn't reach ${server}. Try again in a few minutes.`;
		case "failed":
			return "Colibri couldn't save the key. Try again.";
	}
};

const editLabel = (state: RateLimitKeyState) => {
	if (state === "active") return "Replace key";
	if (state === "rejected") return "Add new key";

	return "Add key";
};

export const HostRateLimitKey = (props: HostRateLimitKeyProps) => {
	const [value, setValue] = createSignal("");
	const [empty, setEmpty] = createSignal(false);
	const [edited, setEdited] = createSignal(false);
	let input: HTMLInputElement | undefined;

	createEffect(() => {
		if (!props.editing) return;

		setValue("");
		setEmpty(false);
		setEdited(false);
		queueMicrotask(() => input?.focus());
	});

	createEffect(() => {
		if (!props.failure) return;

		setEdited(false);
		input?.focus();
	});

	const error = () => {
		if (empty()) return "Enter the key.";
		if (!props.failure || edited()) return undefined;

		return rateLimitKeyFailureMessage(
			props.failure,
			props.server,
			props.spaceName,
		);
	};

	const submit = (event: SubmitEvent) => {
		event.preventDefault();

		const key = value().trim();

		if (!key) {
			setEmpty(true);
			input?.focus();

			return;
		}

		props.onSave(key);
	};

	return (
		<section
			data-rate-limit-key={props.state}
			aria-labelledby="rate-limit-key-title"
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
					<KeyIcon />
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-1">
					<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
						<h2
							id="rate-limit-key-title"
							class="m-0 font-bold text-foreground text-lg"
						>
							Rate limit key
						</h2>
						<Show when={props.state === "active"}>
							<HostingPill tone="success" label="Active" />
						</Show>
						<Show when={props.state === "rejected"}>
							<HostingPill tone="warning" label="Stopped working" />
						</Show>
					</div>
					<p class="m-0 text-pretty text-muted-foreground text-sm leading-prose">
						<Switch>
							<Match when={props.state === "active"}>
								Bridges, history imports and sync for {props.spaceName} skip the
								limits on {props.server}.
							</Match>
							<Match when={props.state !== "active"}>
								{props.server} limits how fast Colibri can write. Bridges and
								history imports slow down or pause when they reach that limit.
								If you run {props.server}, add its bypass key so{" "}
								{props.spaceName} skips those limits.
							</Match>
						</Switch>
					</p>
				</div>
			</div>
			<Show when={props.state === "rejected"}>
				<div
					role="alert"
					class="flex gap-3 rounded-control border border-warning/40 bg-warning/10 p-4"
				>
					<DangerTriangleIcon
						aria-hidden="true"
						class="mt-0.5 size-5 shrink-0 text-warning"
					/>
					<span class="text-pretty text-foreground/85 text-sm leading-prose">
						{props.server} stopped accepting the key, so bridges and imports are
						limited again. Add the server's current key to lift the limits.
					</span>
				</div>
			</Show>
			<Show when={props.state !== "none" && !props.editing}>
				<div class="flex flex-wrap gap-3">
					<Show when={props.addedBy}>
						<HostingStat label="Added by">@{props.addedBy}</HostingStat>
					</Show>
					<Show when={props.addedOn}>
						<HostingStat label="Since">{props.addedOn}</HostingStat>
					</Show>
					<Show when={props.state === "rejected" && props.rejectedOn}>
						<HostingStat label="Stopped on">{props.rejectedOn}</HostingStat>
					</Show>
				</div>
			</Show>
			<Show
				when={props.editing}
				fallback={
					<div class="flex flex-wrap gap-2">
						<Button
							variant={props.state === "active" ? "secondary" : "primary"}
							disabled={props.busy}
							onClick={() => props.onEdit()}
						>
							{editLabel(props.state)}
						</Button>
						<Show when={props.state !== "none"}>
							<Button
								variant="destructive-subtle"
								loading={props.busy}
								disabled={props.busy}
								onClick={() => props.onRemove()}
							>
								Remove key
							</Button>
						</Show>
					</div>
				}
			>
				<form
					data-rate-limit-key-form=""
					noValidate
					class="flex flex-col gap-4"
					onSubmit={submit}
				>
					<TextField
						type="password"
						label="Bypass key"
						description={`The value of PDS_RATE_LIMIT_BYPASS_KEY on ${props.server}. Colibri only sends it to ${props.server}, and only for ${props.spaceName}.`}
						error={error()}
						value={value()}
						onChange={(next) => {
							setValue(next);
							setEmpty(false);
							setEdited(true);
						}}
						readOnly={props.busy}
						autocomplete="off"
						autocapitalize="none"
						autocorrect="off"
						spellcheck={false}
						maxLength={RATE_LIMIT_KEY_MAX_LENGTH}
						ref={(element) => {
							input = element;
						}}
					/>
					<div class="flex flex-wrap gap-2">
						<Button type="submit" loading={props.busy}>
							Save key
						</Button>
						<Button
							variant="secondary"
							disabled={props.busy}
							onClick={() => props.onCancel()}
						>
							Cancel
						</Button>
					</div>
				</form>
			</Show>
		</section>
	);
};
