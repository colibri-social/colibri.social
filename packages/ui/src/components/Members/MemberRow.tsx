import { type JSX, Show, splitProps } from "solid-js";
import { Dynamic } from "solid-js/web";
import { cx } from "../../utils/cx";
import { createMenuTrigger } from "../../utils/gestures";
import {
	nameColorClass,
	nameColorStyle,
	useNameColor,
} from "../../utils/name-color";
import { createRipple } from "../../utils/ripple";
import { createSlot } from "../../utils/slot";
import { isStatusVisible } from "../../utils/status-visibility";
import { Avatar, type AvatarSize, type Presence } from "../Avatar/Avatar";
import { BotBadge } from "../Badge/Badge";
import { OwnerBadge } from "../Roles/OwnerBadge";
import { RoleBadge, type RoleIdentity } from "../Roles/RoleBadge";

export type MemberRowVariant = "mobile" | "desktop";

export type MemberRowProps = {
	name: string;
	seed?: string;
	avatarSrc?: string;
	avatarColor?: string;
	presence?: Presence;
	status?: JSX.Element;
	statusShowWhileOffline?: boolean;
	role?: RoleIdentity;
	bot?: boolean;
	owner?: boolean;
	badge?: JSX.Element;
	offline?: boolean;
	active?: boolean;
	variant?: MemberRowVariant;
	onOpen?: JSX.EventHandler<HTMLElement, MouseEvent>;
	onContextMenu?: JSX.EventHandler<HTMLElement, MouseEvent>;
	onMenu?: (event: Event) => void;
	class?: string;
	"aria-label"?: string;
};

const ringColor: Record<MemberRowVariant, string> = {
	mobile: "var(--popover-highlight)",
	desktop: "var(--card)",
};

export const memberRowBase =
	"flex w-full shrink-0 items-center gap-3 text-left";

export const memberRowShape: Record<MemberRowVariant, string> = {
	mobile: "h-14 p-2",
	desktop: "h-11 rounded-control-lg py-1.5 pr-2 pl-1.5",
};

export const memberAvatarSize = {
	mobile: "md",
	desktop: "base",
} as const satisfies Record<MemberRowVariant, AvatarSize>;

export const MemberRow = (props: MemberRowProps) => {
	const [local, rest] = splitProps(props, [
		"name",
		"seed",
		"avatarSrc",
		"avatarColor",
		"presence",
		"status",
		"statusShowWhileOffline",
		"role",
		"bot",
		"owner",
		"badge",
		"offline",
		"active",
		"variant",
		"onOpen",
		"onMenu",
		"class",
	]);

	const variant = () => {
		return local.variant ?? "desktop";
	};

	const status = createSlot(() => local.status);
	const badge = createSlot(() => local.badge);
	const ripple = createRipple();

	const interactive = () => {
		return !!local.onOpen;
	};

	const nameColor = useNameColor(() => ({
		roleColor: local.role?.color,
		context: "member-list",
	}));

	const presence = (): Presence | undefined => {
		return local.offline ? "offline" : local.presence;
	};

	const statusVisible = () => {
		return (
			status.has() &&
			isStatusVisible({
				presence: presence(),
				showWhileOffline: local.statusShowWhileOffline,
			})
		);
	};

	return (
		<Dynamic
			{...rest}
			component={interactive() ? "button" : "div"}
			type={interactive() ? "button" : undefined}
			ref={(element: HTMLElement) => {
				if (interactive()) ripple(element);

				createMenuTrigger(element, {
					enabled: () => !!local.onMenu,
					onMenu: (event) => local.onMenu?.(event),
				});
			}}
			onClick={local.onOpen}
			data-member-row=""
			data-media-play-host=""
			data-member-menu={local.onMenu ? "" : undefined}
			data-offline={local.offline || undefined}
			data-active={local.active || undefined}
			class={cx(
				memberRowBase,
				memberRowShape[variant()],
				"text-foreground",
				interactive() &&
					cx(
						"ripple cursor-pointer outline-none focus-ring-inset",
						variant() === "mobile"
							? "hover:bg-secondary data-active:bg-secondary"
							: "hover:bg-popover data-active:bg-popover",
					),
				local.class,
			)}
			style={{ "--avatar-ring": ringColor[variant()] }}
		>
			<Avatar
				size={memberAvatarSize[variant()]}
				name={local.name}
				seed={local.seed}
				src={local.avatarSrc}
				color={local.avatarColor}
				presence={presence()}
				class={cx(local.offline && "opacity-50")}
			/>
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="flex min-w-0 items-center gap-1">
					<span
						data-member-name=""
						class={cx(
							"truncate text-base leading-5 font-semibold",
							nameColor() && nameColorClass,
							local.offline && (nameColor() ? "opacity-70" : "opacity-60"),
						)}
						style={nameColorStyle(nameColor())}
					>
						{local.name}
					</span>
					<Show when={local.role?.badge && local.role}>
						{(role) => (
							<RoleBadge
								role={role()}
								interactive={!interactive()}
								class={cx(local.offline && "opacity-50")}
							/>
						)}
					</Show>
					<Show when={local.owner || local.bot || badge.has()}>
						<span
							data-member-badges=""
							class={cx(
								"flex shrink-0 items-center gap-1",
								local.offline && "opacity-50",
							)}
						>
							<Show when={local.owner}>
								<OwnerBadge interactive={!interactive()} />
							</Show>
							<Show when={local.bot}>
								<BotBadge describe={false} />
							</Show>
							<Show when={badge.has()}>{badge()}</Show>
						</span>
					</Show>
				</span>
				<Show when={statusVisible()}>
					<span class="truncate text-xs leading-4 text-muted-foreground">
						{status()}
					</span>
				</Show>
			</span>
		</Dynamic>
	);
};
