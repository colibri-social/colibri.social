import { createEffect, createSignal, on, Show } from "solid-js";
import { Button } from "../Button/Button";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { AnchoredPicker } from "../EmojiPicker/EmojiPickerPopover";

export type CustomEmojiDrawerProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	name: string;
	src: string;
	alt?: string;
	source?: string;
	handle?: string;
	packName?: string;
	followed?: boolean;
	onFollowChange?: (follow: boolean) => Promise<void> | void;
	onShowPack?: () => void;
	platform?: "mobile" | "desktop";
	anchorElement?: HTMLElement;
};

export const CustomEmojiDrawer = (props: CustomEmojiDrawerProps) => {
	const [pending, setPending] = createSignal(false);
	const [failed, setFailed] = createSignal(false);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (!open) return;

				setPending(false);
				setFailed(false);
			},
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

	const desktop = () => {
		return props.platform === "desktop";
	};

	const body = () => {
		return (
			<div
				data-custom-emoji-drawer=""
				data-platform={desktop() ? "desktop" : "mobile"}
				class="flex min-w-0 flex-col gap-3"
			>
				<div class="flex min-w-0 items-center gap-3">
					<img
						src={props.src}
						alt={props.alt ?? shortcode()}
						draggable={false}
						data-custom-emoji-preview=""
						class="emoji-shadow size-10 shrink-0 object-contain"
					/>
					<div class="flex min-w-0 flex-col">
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
						<Show when={props.source || props.packName}>
							<span
								data-custom-emoji-source=""
								class="min-w-0 text-xs leading-4 [overflow-wrap:anywhere] text-muted-foreground"
							>
								{[props.source, props.packName].filter(Boolean).join(" · ")}
							</span>
						</Show>
					</div>
				</div>
				<Show
					when={props.onFollowChange || (props.packName && props.onShowPack)}
				>
					<div class="flex gap-2">
						<Show when={props.onFollowChange}>
							<Button
								block
								class="h-8 px-3 text-xs"
								variant={props.followed ? "secondary" : "primary"}
								loading={pending()}
								onClick={() => void run(!props.followed)}
							>
								{props.followed ? "Unfollow emoji" : "Follow emoji"}
							</Button>
						</Show>
						<Show when={props.packName && props.onShowPack}>
							<Button
								block
								class="h-8 px-3 text-xs"
								variant="secondary"
								onClick={() => props.onShowPack?.()}
							>
								Show pack
							</Button>
						</Show>
					</div>
				</Show>
				<Show when={failed()}>
					<p role="alert" class="text-xs text-destructive">
						Couldn't update your emoji. Try again.
					</p>
				</Show>
			</div>
		);
	};

	return (
		<Show
			when={desktop()}
			fallback={
				<Drawer open={props.open} onOpenChange={props.onOpenChange}>
					<DrawerContent aria-label={shortcode()}>{body()}</DrawerContent>
				</Drawer>
			}
		>
			<AnchoredPicker
				platform="desktop"
				open={props.open}
				onOpenChange={props.onOpenChange}
				anchorElement={props.anchorElement}
				placement="top"
				label={shortcode()}
				class="w-fit max-w-72 min-w-56 p-3"
			>
				{body()}
			</AnchoredPicker>
		</Show>
	);
};
