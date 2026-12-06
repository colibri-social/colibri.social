import { AddCircleIcon } from "@solar-icons/solid/bold/add-circle";
import { AddFolderIcon } from "@solar-icons/solid/bold/add-folder";
import { BellIcon } from "@solar-icons/solid/bold/bell";
import { BellOffIcon } from "@solar-icons/solid/bold/bell-off";
import { Logout2Icon } from "@solar-icons/solid/bold/logout-2";
import { SettingsIcon } from "@solar-icons/solid/bold/settings";
import { SortVerticalIcon } from "@solar-icons/solid/bold/sort-vertical";
import { UserPlusRoundedIcon } from "@solar-icons/solid/bold/user-plus-rounded";
import { type JSX, Show } from "solid-js";
import { Dynamic } from "solid-js/web";
import { ActionTile, ActionTiles } from "../Channels/ChannelListHeader";
import { markReadIcon } from "../ContextMenu/menu-entries";
import type { SpaceContextMenuActions } from "../ContextMenu/SpaceMenu";
import {
	DeveloperModeCard,
	type DeveloperModeCardProps,
} from "../DeveloperMode/DeveloperModeCard";
import { Drawer, DrawerContent } from "../Drawer/Drawer";
import { DestructiveRow, ListGroup, NavRow, ToggleRow } from "../List/List";
import type { HandleChipRole } from "./SpaceMeta";
import { SpaceProfileHeader } from "./SpaceProfileHeader";

export type SpaceDrawerProps = SpaceContextMenuActions & {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	name: string;
	iconSrc?: string;
	bannerSrc?: string;
	bannerColor?: string;
	memberCount: number;
	memberLabel?: string;
	ownerHandle?: string;
	handleRole?: HandleChipRole;
	onOwnerClick?: (anchor: HTMLElement) => void;
	description?: string;
	developer?: DeveloperModeCardProps;
	notice?: (close: () => void) => JSX.Element;
};

export const SpaceDrawer = (props: SpaceDrawerProps) => {
	const run = (action?: () => void) => {
		return () => {
			props.onOpenChange(false);
			action?.();
		};
	};

	const ownerClick = () => {
		const open = props.onOwnerClick;

		if (!open) return undefined;

		return (anchor: HTMLElement) => {
			props.onOpenChange(false);
			open(anchor);
		};
	};

	const tileCount = () => {
		return [
			props.onInvite,
			props.onOpenNotificationSettings,
			props.onOpenSettings,
		].filter(Boolean).length;
	};

	const hasTiles = () => {
		return tileCount() > 1;
	};

	const loneTile = () => {
		return tileCount() === 1;
	};

	const notificationRow = () => {
		return loneTile() && !!props.onOpenNotificationSettings;
	};

	const hasNotifications = () => {
		return !!(props.onMarkAsRead || props.onMutedChange || notificationRow());
	};

	const hasChannels = () => {
		return !!(
			props.onCreateChannel ||
			props.onCreateCategory ||
			props.onReorderChannels
		);
	};

	return (
		<Drawer
			open={props.open}
			onOpenChange={props.onOpenChange}
			initialFocus="content"
		>
			<DrawerContent
				aria-label={props.name}
				headerBleed
				header={
					<SpaceProfileHeader
						name={props.name}
						iconSrc={props.iconSrc}
						bannerSrc={props.bannerSrc}
						bannerColor={props.bannerColor}
						memberCount={props.memberCount}
						memberLabel={props.memberLabel}
						ownerHandle={props.ownerHandle}
						handleRole={props.handleRole}
						onOwnerClick={ownerClick()}
						description={props.description}
					/>
				}
			>
				<Show when={props.notice}>
					{(notice) => notice()(() => props.onOpenChange(false))}
				</Show>
				<Show when={hasTiles()}>
					<ActionTiles>
						<Show when={props.onInvite}>
							<ActionTile
								icon={<UserPlusRoundedIcon />}
								label="Invite"
								onClick={run(props.onInvite)}
							/>
						</Show>
						<Show when={props.onOpenNotificationSettings}>
							<ActionTile
								icon={<BellIcon />}
								label="Notifications"
								onClick={run(props.onOpenNotificationSettings)}
							/>
						</Show>
						<Show when={props.onOpenSettings}>
							<ActionTile
								icon={<SettingsIcon />}
								label="Settings"
								badge={props.settingsBadge}
								badgeLabel={props.settingsBadgeLabel}
								onClick={run(props.onOpenSettings)}
							/>
						</Show>
					</ActionTiles>
				</Show>
				<Show when={loneTile() && (props.onInvite || props.onOpenSettings)}>
					<ListGroup>
						<Show when={props.onInvite}>
							<NavRow
								icon={<UserPlusRoundedIcon />}
								label="Invite people"
								onClick={run(props.onInvite)}
							/>
						</Show>
						<Show when={props.onOpenSettings}>
							<NavRow
								icon={<SettingsIcon />}
								label="Manage Space"
								badge={props.settingsBadge}
								badgeLabel={props.settingsBadgeLabel}
								onClick={run(props.onOpenSettings)}
							/>
						</Show>
					</ListGroup>
				</Show>
				<Show when={hasNotifications()}>
					<ListGroup>
						<Show when={notificationRow()}>
							<NavRow
								icon={<BellIcon />}
								label="Notification settings"
								onClick={run(props.onOpenNotificationSettings)}
							/>
						</Show>
						<Show when={props.onMarkAsRead}>
							<NavRow
								icon={<Dynamic component={markReadIcon("group")} />}
								label="Mark as read"
								onClick={run(props.onMarkAsRead)}
							/>
						</Show>
						<Show when={props.onMutedChange}>
							<ToggleRow
								icon={<BellOffIcon />}
								title="Mute Space"
								checked={!!props.muted}
								onChange={(checked) => props.onMutedChange?.(checked)}
							/>
						</Show>
					</ListGroup>
				</Show>
				<Show when={hasChannels()}>
					<ListGroup>
						<Show when={props.onCreateChannel}>
							<NavRow
								icon={<AddCircleIcon />}
								label="Create channel"
								onClick={run(props.onCreateChannel)}
							/>
						</Show>
						<Show when={props.onCreateCategory}>
							<NavRow
								icon={<AddFolderIcon />}
								label="Create category"
								onClick={run(props.onCreateCategory)}
							/>
						</Show>
						<Show when={props.onReorderChannels}>
							<NavRow
								icon={<SortVerticalIcon />}
								label="Reorder channels"
								onClick={run(props.onReorderChannels)}
							/>
						</Show>
					</ListGroup>
				</Show>
				<Show when={props.onLeave}>
					<ListGroup>
						<DestructiveRow
							icon={<Logout2Icon />}
							label="Leave Space"
							onClick={run(props.onLeave)}
						/>
					</ListGroup>
				</Show>
				<Show when={props.developerMode && props.developer}>
					{(developer) => <DeveloperModeCard {...developer()} />}
				</Show>
			</DrawerContent>
		</Drawer>
	);
};
