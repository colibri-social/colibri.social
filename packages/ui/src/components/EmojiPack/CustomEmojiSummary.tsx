import { createEffect, createSignal, type JSX, on, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { Button } from "../Button/Button";

export type CustomEmojiSummaryDetails = {
	handle?: string;
	source?: string;
	packName?: string;
	followed?: boolean;
	onFollowChange?: (follow: boolean) => Promise<void> | void;
	onShowPack?: () => void;
};

export type CustomEmojiSummaryLayout = "compact" | "stacked";

export type CustomEmojiSummaryProps = CustomEmojiSummaryDetails & {
	name: string;
	src?: string;
	alt?: string;
	preview?: JSX.Element;
	layout: CustomEmojiSummaryLayout;
	resetKey?: unknown;
	class?: string;
};

export const CustomEmojiSummary = (props: CustomEmojiSummaryProps) => {
	const [pending, setPending] = createSignal(false);
	const [failed, setFailed] = createSignal(false);

	createEffect(
		on(
			() => props.resetKey,
			() => {
				setPending(false);
				setFailed(false);
			},
			{ defer: true },
		),
	);

	const run = async (follow: boolean) => {
		const action = props.onFollowChange;

		if (!action || pending()) return;

		setPending(true);
		setFailed(false);

		try {
			await action(follow);
		} catch {
			setFailed(true);
		} finally {
			setPending(false);
		}
	};

	const shortcode = () => {
		return `:${props.name}:`;
	};

	const compact = () => {
		return props.layout === "compact";
	};

	const showPack = () => {
		return !!props.packName && !!props.onShowPack;
	};

	const sourceLine = () => {
		return [props.source, props.packName].filter(Boolean).join(" · ");
	};

	const buttonClass = () => {
		return compact() ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-xs";
	};

	const preview = () => {
		return (
			props.preview ?? (
				<img
					src={props.src}
					alt={props.alt ?? shortcode()}
					draggable={false}
					data-custom-emoji-preview=""
					class="emoji-shadow size-full object-contain"
				/>
			)
		);
	};

	const actions = () => {
		return (
			<Show when={props.onFollowChange || showPack()}>
				<div data-custom-emoji-actions="" class="flex gap-2">
					<Show when={props.onFollowChange}>
						<Button
							block
							class={buttonClass()}
							variant={props.followed ? "secondary" : "primary"}
							loading={pending()}
							onClick={() => void run(!props.followed)}
						>
							{props.followed ? "Unfollow emoji" : "Follow emoji"}
						</Button>
					</Show>
					<Show when={showPack()}>
						<Button
							block
							class={buttonClass()}
							variant="secondary"
							onClick={() => props.onShowPack?.()}
						>
							Show pack
						</Button>
					</Show>
				</div>
			</Show>
		);
	};

	return (
		<div
			data-custom-emoji-summary=""
			data-layout={props.layout}
			class={cx("flex min-w-0 flex-col gap-3", props.class)}
		>
			<div class="flex min-w-0 items-center gap-3">
				<span
					class={cx(
						"flex shrink-0 items-center justify-center",
						compact() ? "size-8" : "size-10",
					)}
				>
					{preview()}
				</span>
				<div class="flex min-w-0 flex-1 flex-col">
					<span class="min-w-0 truncate text-sm leading-5 font-semibold">
						{shortcode()}
					</span>
					<Show when={props.handle}>
						{(handle) => (
							<span
								data-custom-emoji-handle=""
								class="min-w-0 truncate text-xs leading-4 text-muted-foreground"
							>
								@{handle()}
							</span>
						)}
					</Show>
					<Show when={sourceLine()}>
						<span
							data-custom-emoji-source=""
							class={cx(
								"min-w-0 text-xs leading-4 text-muted-foreground",
								compact() ? "truncate" : "[overflow-wrap:anywhere]",
							)}
						>
							{sourceLine()}
						</span>
					</Show>
				</div>
			</div>
			{actions()}
			<Show when={failed()}>
				<p role="alert" class="text-xs text-destructive">
					Couldn't update your emoji. Try again.
				</p>
			</Show>
		</div>
	);
};
