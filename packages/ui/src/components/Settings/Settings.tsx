import { ClockCircleIcon } from "@solar-icons/solid/bold/clock-circle";
import { HashtagIcon } from "@solar-icons/solid/bold/hashtag";
import { MenuDotsVerticalIcon } from "@solar-icons/solid/bold/menu-dots-vertical";
import { ShieldCheckIcon } from "@solar-icons/solid/bold/shield-check";
import { TransferHorizontalIcon } from "@solar-icons/solid/bold/transfer-horizontal";
import { UnlinkIcon } from "@solar-icons/solid/bold/unlink";
import { UserIcon } from "@solar-icons/solid/bold/user";
import { VerifiedCheckIcon } from "@solar-icons/solid/bold/verified-check";
import { AltArrowDownIcon } from "@solar-icons/solid/linear/alt-arrow-down";
import { AltArrowUpIcon } from "@solar-icons/solid/linear/alt-arrow-up";
import {
	createSignal,
	For,
	type JSX,
	onCleanup,
	Show,
	splitProps,
} from "solid-js";
import { copyText } from "../../utils/clipboard";
import { cx } from "../../utils/cx";
import { isStaticSource } from "../../utils/playback";
import { createSlot } from "../../utils/slot";
import { AnimatedImage } from "../AnimatedImage/AnimatedImage";
import { Avatar } from "../Avatar/Avatar";
import { Button } from "../Button/Button";
import { Card } from "../Card/Card";
import { Checkbox } from "../Checkbox/Checkbox";
import {
	DropdownMenu,
	type DropdownMenuEntry,
} from "../DropdownMenu/DropdownMenu";
import { IconButton } from "../IconButton/IconButton";
import { InviteStateBadge } from "../Invite/InviteStateBadge";
import type { InviteState } from "../Invite/invite-links";
import { ListGroup, type SectionLabelAction } from "../List/List";
import { SpaceIcon } from "../Space/SpaceIcon";
import { TableText } from "../Table/TableText";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";

const COPIED_MS = 1500;

const cardMenuButton =
	"bg-secondary-highlight not-aria-disabled:hover:bg-accent data-pressed:bg-accent border-transparent";

export type CardInfoRowProps = {
	icon: JSX.Element;
	label: JSX.Element;
	children: JSX.Element;
	class?: string;
};

export const CardInfoRow = (props: CardInfoRowProps) => {
	return (
		<div class={cx("flex min-h-6 min-w-0 items-center gap-2", props.class)}>
			<span class="flex size-6 shrink-0 items-center justify-center text-muted-foreground [&>svg]:size-6">
				{props.icon}
			</span>
			<span class="shrink-0 text-base text-muted-foreground">
				{props.label}
			</span>
			<span class="flex min-w-0 items-center gap-1 text-base font-semibold text-foreground">
				{props.children}
			</span>
		</div>
	);
};

export type InviteCardProps = {
	code: string;
	copyValue: string;
	expires: JSX.Element;
	creator: { handle: string; avatar?: string; did?: string };
	uses: JSX.Element;
	joining?: JSX.Element;
	state?: InviteState;
	onCopy?: (value: string) => void;
	onMenu?: (event: MouseEvent) => void;
	class?: string;
};

export const InviteCard = (props: InviteCardProps) => {
	const joining = createSlot(() => props.joining);
	const [copied, setCopied] = createSignal(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	onCleanup(() => clearTimeout(timer));

	const active = () => {
		return (props.state ?? "active") === "active";
	};

	const copy = async (anchor: HTMLElement) => {
		if (!active()) return;
		if (!(await copyText(props.copyValue, anchor))) return;

		clearTimeout(timer);
		setCopied(true);
		timer = setTimeout(() => setCopied(false), COPIED_MS);
		props.onCopy?.(props.copyValue);
	};

	return (
		<div class={cx("relative w-full", props.class)}>
			<Card
				tone="secondary"
				data-invite-state={props.state ?? "active"}
				onClick={
					active() ? (event) => void copy(event.currentTarget) : undefined
				}
				class="flex flex-col gap-2 p-4"
			>
				<span class="flex h-7 min-w-0 items-center gap-2 pr-9">
					<Show when={active()}>
						<span class="sr-only">Copy invite link </span>
					</Show>
					<span
						class={cx(
							"min-w-0 truncate text-xl leading-none font-bold",
							!active() && "text-muted-foreground",
						)}
					>
						{props.code}
					</span>
					<InviteStateBadge state={props.state ?? "active"} />
					<span
						aria-hidden="true"
						data-copied={copied() || undefined}
						class="ml-auto shrink-0 text-sm font-semibold text-muted-foreground opacity-0 transition-opacity duration-[calc(var(--duration-color)*var(--motion-scale))] data-copied:opacity-100 reduced-motion:transition-none"
					>
						Copied
					</span>
				</span>
				<CardInfoRow
					icon={<ClockCircleIcon />}
					label={props.state === "expired" ? "Expired:" : "Expires in:"}
				>
					{props.expires}
				</CardInfoRow>
				<CardInfoRow icon={<UserIcon />} label="Created by:">
					<Avatar
						size="xs"
						name={props.creator.handle}
						seed={props.creator.did ?? props.creator.handle}
						src={props.creator.avatar}
						class="shrink-0"
					/>
					<span class="min-w-0 truncate text-sm">{props.creator.handle}</span>
				</CardInfoRow>
				<CardInfoRow icon={<HashtagIcon />} label="Uses:">
					{props.uses}
				</CardInfoRow>
				<Show when={joining.has()}>
					<CardInfoRow icon={<ShieldCheckIcon />} label="Joining:">
						{joining()}
					</CardInfoRow>
				</Show>
			</Card>
			<IconButton
				size="sm"
				label={`More actions for invite ${props.code}`}
				icon={<MenuDotsVerticalIcon />}
				onClick={(event) => props.onMenu?.(event)}
				class={cx("absolute top-[17px] right-[17px]", cardMenuButton)}
			/>
			<span role="status" aria-live="polite" class="sr-only">
				{copied() ? "Invite link copied" : ""}
			</span>
		</div>
	);
};

export type BridgeCardProps = {
	name: JSX.Element;
	verified?: boolean;
	service: string;
	bridgedWith: JSX.Element;
	menuLabel?: string;
	onMenu?: (event: MouseEvent) => void;
	class?: string;
};

export const BridgeCard = (props: BridgeCardProps) => {
	return (
		<Card tone="secondary" class={cx("flex flex-col gap-2 p-4", props.class)}>
			<div class="flex flex-col gap-1">
				<div class="flex min-w-0 items-center justify-between gap-2">
					<span class="flex min-w-0 items-center gap-2">
						<span class="min-w-0 truncate text-xl leading-7 font-bold">
							{props.name}
						</span>
						<Show when={props.verified}>
							<VerifiedCheckIcon
								class="size-6 shrink-0 text-primary"
								aria-label="Verified"
								role="img"
							/>
						</Show>
					</span>
					<IconButton
						size="sm"
						label={props.menuLabel ?? "More actions for bridge"}
						icon={<MenuDotsVerticalIcon />}
						onClick={(event) => props.onMenu?.(event)}
						class={cardMenuButton}
					/>
				</div>
				<div class="flex min-w-0 items-center gap-2 text-xs">
					<span class="shrink-0 text-muted-foreground">Service:</span>
					<TableText class="font-semibold" text={props.service} />
				</div>
			</div>
			<CardInfoRow icon={<TransferHorizontalIcon />} label="Bridged with:">
				<span class="min-w-0 truncate">{props.bridgedWith}</span>
			</CardInfoRow>
		</Card>
	);
};

export type StepListProps = JSX.OlHTMLAttributes<HTMLOListElement>;

export const StepList = (props: StepListProps) => {
	const [local, rest] = splitProps(props, ["class", "children"]);

	return (
		<ol
			{...rest}
			class={cx(
				"m-0 flex list-none flex-col gap-4 p-0 [counter-reset:step]",
				local.class,
			)}
		>
			{local.children}
		</ol>
	);
};

export type StepProps = {
	title: JSX.Element;
	description?: JSX.Element;
	children?: JSX.Element;
	class?: string;
};

export const Step = (props: StepProps) => {
	const children = createSlot(() => props.children);

	return (
		<li
			class={cx("flex items-start gap-2 [counter-increment:step]", props.class)}
		>
			<span
				aria-hidden="true"
				class="flex size-[34px] shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-base font-bold before:content-[counter(step)]"
			/>
			<div class="flex min-w-0 flex-1 flex-col gap-2">
				<span class="flex min-h-8 items-center text-base font-bold">
					{props.title}
				</span>
				<Show when={props.description}>
					<p class="m-0 text-sm leading-prose text-muted-foreground">
						{props.description}
					</p>
				</Show>
				<Show when={children.has()}>{children()}</Show>
			</div>
		</li>
	);
};

export type EmojiRowProps = {
	name: string;
	src: string;
	variant?: "row" | "tile";
	uploader?: { handle: string; avatar?: string };
	menuLabel?: string;
	onMenu?: (event: MouseEvent) => void;
	selectable?: boolean;
	selected?: boolean;
	onSelectedChange?: (selected: boolean) => void;
	class?: string;
};

export const EmojiRow = (props: EmojiRowProps) => {
	const tile = () => {
		return props.variant === "tile";
	};

	return (
		<div
			data-emoji-row={props.name}
			data-variant={tile() ? "tile" : undefined}
			class={cx(
				"group/emoji-row flex w-full items-center pl-3",
				tile()
					? "h-13 gap-3 rounded-control bg-secondary pr-2 transition-colors duration-[calc(var(--duration-color)*var(--motion-scale))] focus-within:bg-secondary-highlight hover:bg-secondary-highlight"
					: "h-10 mobile:h-11 gap-2",
				!tile() && (props.selectable ? "pr-2" : "pr-3"),
				props.class,
			)}
		>
			<AnimatedImage
				src={props.src}
				alt=""
				width={tile() ? 28 : 24}
				height={tile() ? 28 : 24}
				class={cx("shrink-0 object-contain", tile() ? "size-7" : "size-6")}
			/>
			<span class="min-w-0 flex-1 truncate text-sm font-semibold">
				:{props.name}:
			</span>
			<Show when={props.uploader}>
				{(uploader) => (
					<>
						<TableText
							class="max-w-[40%] text-xs text-muted-foreground"
							text={uploader().handle}
						/>
						<Show
							when={uploader().avatar}
							fallback={
								<span
									aria-hidden="true"
									class="size-4 shrink-0 rounded-full bg-accent"
								/>
							}
						>
							{(avatar) => (
								<AnimatedImage
									src={avatar()}
									alt=""
									animated={!isStaticSource(avatar())}
									playback="demand"
									frameSize={16}
									width={16}
									height={16}
									class="size-4 shrink-0 rounded-full object-cover outline-1 -outline-offset-1 outline-white/8 light:outline-black/8"
								/>
							)}
						</Show>
					</>
				)}
			</Show>
			<Show
				when={props.selectable}
				fallback={
					<Show when={props.onMenu}>
						<IconButton
							size="sm"
							variant="ghost"
							label={props.menuLabel ?? `More actions for :${props.name}:`}
							icon={<MenuDotsVerticalIcon />}
							onClick={(event) => props.onMenu?.(event)}
							class={cx(
								"text-muted-foreground",
								tile()
									? "opacity-0 group-focus-within/emoji-row:opacity-100 group-hover/emoji-row:opacity-100 pointer-coarse:opacity-100"
									: "-mx-1.5",
							)}
						/>
					</Show>
				}
			>
				<Checkbox
					aria-label={`Include :${props.name}:`}
					checked={props.selected ?? false}
					onChange={(next) => props.onSelectedChange?.(next)}
				/>
			</Show>
		</div>
	);
};

export type FollowedEmojiRowProps = JSX.HTMLAttributes<HTMLDivElement> & {
	kind: "pack" | "emoji";
	title: string;
	detail: string;
	previews: string[];
	removing?: boolean;
	onRemove: () => void;
	onCopyLink?: () => void;
	variant?: "row" | "card";
};

const FOLLOWED_EMOJI_ROW_COPY = {
	remove: "Remove",
	copyLink: "Copy Pack Link",
} as const;

export const FollowedEmojiRow = (props: FollowedEmojiRowProps) => {
	const [local, rest] = splitProps(props, [
		"kind",
		"title",
		"detail",
		"previews",
		"removing",
		"onRemove",
		"onCopyLink",
		"variant",
		"class",
	]);

	const single = () => {
		return local.kind === "emoji";
	};

	const box = () => {
		return local.variant === "card"
			? "rounded-control bg-secondary p-3"
			: "px-3 py-2";
	};

	const previewSize = () => {
		return single() ? 32 : 18;
	};

	const removeButton = (block: boolean) => {
		return (
			<Button
				variant="secondary"
				block={block}
				class={block ? undefined : "h-8 px-3 text-xs"}
				aria-label={`${FOLLOWED_EMOJI_ROW_COPY.remove} ${local.title}`}
				loading={local.removing}
				onClick={() => local.onRemove()}
			>
				{FOLLOWED_EMOJI_ROW_COPY.remove}
			</Button>
		);
	};

	const summary = () => {
		return (
			<>
				<span
					aria-hidden="true"
					class="flex h-8 w-14 shrink-0 items-center justify-center gap-0.5 text-muted-foreground [&>svg]:size-6"
				>
					<Show when={local.previews.length > 0} fallback={<UnlinkIcon />}>
						<For each={local.previews}>
							{(src) => (
								<AnimatedImage
									src={src}
									alt=""
									width={previewSize()}
									height={previewSize()}
									class={cx(
										"emoji-shadow shrink-0 object-contain",
										single() ? "size-8" : "size-[18px]",
									)}
								/>
							)}
						</For>
					</Show>
				</span>
				<span class="flex min-w-0 flex-1 flex-col">
					<span class="truncate text-sm leading-5 font-semibold">
						{local.title}
					</span>
					<span class="truncate text-xs leading-4 text-muted-foreground">
						{local.detail}
					</span>
				</span>
			</>
		);
	};

	return (
		<Show
			when={!single()}
			fallback={
				<div
					{...rest}
					class={cx(
						"flex min-h-14 w-full items-center gap-3",
						box(),
						local.class,
					)}
				>
					{summary()}
					<span class="flex shrink-0">{removeButton(false)}</span>
				</div>
			}
		>
			<div
				{...rest}
				class={cx("flex w-full flex-col gap-2", box(), local.class)}
			>
				<div class="flex min-h-10 items-center gap-3">{summary()}</div>
				<div
					class="grid gap-2"
					classList={{
						"grid-cols-2": Boolean(local.onCopyLink),
						"grid-cols-1": !local.onCopyLink,
					}}
				>
					<Show when={local.onCopyLink}>
						{(copy) => (
							<Button
								variant="secondary"
								block
								aria-label={`${FOLLOWED_EMOJI_ROW_COPY.copyLink} for ${local.title}`}
								onClick={() => copy()()}
							>
								{FOLLOWED_EMOJI_ROW_COPY.copyLink}
							</Button>
						)}
					</Show>
					{removeButton(true)}
				</div>
			</div>
		</Show>
	);
};

export type BridgeStatusTone = "active" | "warning" | "error";

export type BridgeSummaryCardProps = {
	name: string;
	platform: string;
	handle: string;
	verified?: boolean;
	icon?: JSX.Element;
	channels: readonly string[];
	maxChannels?: number;
	status: { tone: BridgeStatusTone; label: string };
	mirrorModeration?: boolean;
	menuLabel?: string;
	menuItems?: DropdownMenuEntry[];
	class?: string;
};

const statusDotClass: Record<BridgeStatusTone, string> = {
	active: "bg-success",
	warning: "bg-warning",
	error: "bg-destructive",
};

const BRIDGE_CHANNEL_CHIPS = 3;

export const BridgeSummaryCard = (props: BridgeSummaryCardProps) => {
	const icon = createSlot(() => props.icon);

	const limit = () => {
		return props.maxChannels ?? BRIDGE_CHANNEL_CHIPS;
	};

	const shown = () => {
		return props.channels.slice(0, limit());
	};

	const hidden = () => {
		return props.channels.slice(limit());
	};

	return (
		<Card
			tone="secondary"
			data-bridge-summary={props.name}
			class={cx("flex min-w-0 flex-col gap-4 p-4", props.class)}
		>
			<div class="flex min-w-0 items-start gap-3">
				<span class="flex size-8 shrink-0 items-center justify-center [&>svg]:size-6">
					<Show
						when={icon.has()}
						fallback={
							<SpaceIcon
								name={props.platform}
								size={32}
								class="bg-accent text-foreground"
							/>
						}
					>
						{icon()}
					</Show>
				</span>
				<div class="flex min-w-0 flex-1 flex-col gap-0.5">
					<span class="flex min-w-0 items-center gap-1.5">
						<TableText
							class="text-base leading-5 font-bold"
							text={props.name}
						/>
						<Show when={props.verified}>
							<VerifiedCheckIcon
								class="size-4 shrink-0 text-primary"
								aria-label="Verified"
								role="img"
							/>
						</Show>
					</span>
					<TableText
						class="text-xs text-muted-foreground"
						text={`${props.platform} bridge by ${props.handle}`}
					/>
				</div>
				<Show when={props.menuItems?.length}>
					<DropdownMenu
						platform="desktop"
						label={props.menuLabel ?? `${props.name} bridge options`}
						items={props.menuItems}
						placement="bottom-end"
						triggerAs={IconButton}
						triggerProps={{
							size: "sm",
							label: props.menuLabel ?? `More actions for ${props.name} bridge`,
							icon: <MenuDotsVerticalIcon />,
							class: cx("-mt-0.5 -mr-0.5", cardMenuButton),
						}}
					/>
				</Show>
			</div>
			<Show
				when={props.channels.length > 0}
				fallback={
					<p class="m-0 text-sm leading-prose text-muted-foreground">
						No channels linked yet
					</p>
				}
			>
				<ul
					aria-label="Linked channels"
					data-bridge-channels=""
					class="m-0 flex min-w-0 list-none flex-wrap gap-1.5 p-0"
				>
					<For each={shown()}>
						{(channel) => (
							<li class="flex min-w-0 max-w-full">
								<span
									data-bridge-channel=""
									class="flex h-6 min-w-0 items-center gap-1 rounded-full bg-secondary-highlight pr-2.5 pl-1.5 text-xs font-semibold"
								>
									<HashtagIcon
										aria-hidden="true"
										class="size-3.5 shrink-0 text-muted-foreground"
									/>
									<TableText text={channel} />
								</span>
							</li>
						)}
					</For>
					<Show when={hidden().length > 0}>
						<li class="flex shrink-0">
							<Tooltip placement="top">
								<TooltipTrigger
									as="span"
									tabIndex={0}
									data-bridge-channels-more=""
									aria-label={`${hidden().length} more: ${hidden().join(", ")}`}
									class="focus-ring flex h-6 cursor-default items-center rounded-full bg-secondary-highlight px-2.5 text-xs font-semibold text-muted-foreground"
								>
									{`+${hidden().length}`}
								</TooltipTrigger>
								<TooltipContent>{hidden().join(", ")}</TooltipContent>
							</Tooltip>
						</li>
					</Show>
				</ul>
			</Show>
			<div class="mt-auto flex min-w-0 items-center justify-between gap-3 text-xs">
				<span
					data-bridge-status={props.status.tone}
					class="flex min-w-0 items-center gap-1.5 font-semibold"
				>
					<span
						aria-hidden="true"
						class={cx(
							"size-2 shrink-0 rounded-full",
							statusDotClass[props.status.tone],
						)}
					/>
					<span class="min-w-0 truncate">{props.status.label}</span>
				</span>
				<Show when={props.mirrorModeration !== undefined}>
					<span class="shrink-0 text-muted-foreground">
						{`Mirror moderation: ${props.mirrorModeration ? "on" : "off"}`}
					</span>
				</Show>
			</div>
		</Card>
	);
};

export const EMOJI_PACK_PREVIEW_SIZE = 10;

export type EmojiPackGroupProps<T> = {
	label: JSX.Element;
	items: readonly T[];
	previewSize?: number;
	showAll?: boolean;
	expanded?: boolean;
	defaultExpanded?: boolean;
	onExpandedChange?: (expanded: boolean) => void;
	actions?: readonly SectionLabelAction[];
	columns?: 1 | 2;
	class?: string;
	children: (item: T) => JSX.Element;
};

export const EmojiPackGroup = <T,>(props: EmojiPackGroupProps<T>) => {
	const [inner, setInner] = createSignal(props.defaultExpanded ?? false);

	const limit = () => {
		return props.previewSize ?? EMOJI_PACK_PREVIEW_SIZE;
	};

	const expanded = () => {
		return props.showAll || (props.expanded ?? inner());
	};

	const hidden = () => {
		return Math.max(0, props.items.length - limit());
	};

	const visible = () => {
		return expanded() ? props.items : props.items.slice(0, limit());
	};

	const toggle = () => {
		const next = !expanded();

		setInner(next);
		props.onExpandedChange?.(next);
	};

	return (
		<div class={cx("flex w-full flex-col gap-2", props.class)}>
			<ListGroup
				label={props.label}
				actions={props.actions}
				columns={props.columns}
			>
				<For each={visible()}>{(item) => props.children(item)}</For>
			</ListGroup>
			<Show when={hidden() > 0 && !props.showAll}>
				<button
					type="button"
					aria-expanded={expanded()}
					data-emoji-pack-toggle=""
					onClick={toggle}
					class={cx(
						"flex cursor-pointer items-center gap-1 self-start rounded-control-xs border-0 bg-transparent p-0 text-sm font-semibold text-primary-highlight",
						"transition-opacity duration-[calc(var(--duration-color)*var(--motion-scale))] hover:opacity-80 active:opacity-70",
						"focus-ring",
					)}
				>
					<span class="flex size-4 shrink-0 items-center justify-center [&>svg]:size-4">
						<Show when={expanded()} fallback={<AltArrowDownIcon />}>
							<AltArrowUpIcon />
						</Show>
					</span>
					{expanded() ? "Show less" : `Show ${hidden()} more`}
				</button>
			</Show>
		</div>
	);
};
