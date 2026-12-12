import { CameraIcon } from "@solar-icons/solid/bold/camera";
import { EndCallRoundedIcon } from "@solar-icons/solid/bold/end-call-rounded";
import { FullScreenIcon } from "@solar-icons/solid/bold/full-screen";
import { MonitorCameraIcon } from "@solar-icons/solid/bold/monitor-camera";
import { ShieldUserIcon } from "@solar-icons/solid/bold/shield-user";
import { SquareArrowRightUpIcon } from "@solar-icons/solid/bold/square-arrow-right-up";
import { TransferHorizontalIcon } from "@solar-icons/solid/bold/transfer-horizontal";
import { UserBlockIcon } from "@solar-icons/solid/bold/user-block";
import { UserBlockRoundedIcon } from "@solar-icons/solid/bold/user-block-rounded";
import { UserCheckIcon } from "@solar-icons/solid/bold/user-check";
import { UserCircleIcon } from "@solar-icons/solid/bold/user-circle";
import { UserMinusRoundedIcon } from "@solar-icons/solid/bold/user-minus-rounded";
import { UsersGroupRoundedIcon } from "@solar-icons/solid/bold/users-group-rounded";
import { VolumeIcon } from "@solar-icons/solid/bold/volume";
import { VolumeCrossIcon } from "@solar-icons/solid/bold/volume-cross";
import { createMemo, type JSX, untrack, type ValidComponent } from "solid-js";
import { HeadphonesSlashIcon, MicrophoneSlashIcon } from "../../icons/custom";
import {
	DropdownMenu,
	type DropdownMenuCheckboxEntry,
	type DropdownMenuEntry,
	type DropdownMenuPlacement,
} from "../DropdownMenu/DropdownMenu";
import { RoleColorDot } from "../Roles/RoleBadge";
import {
	type DeveloperMenuActions,
	developerEntry,
	EntryContextMenu,
	type MenuSection,
	sectionEntries,
	type TargetContextMenuProps,
} from "./menu-entries";

export type MemberMenuRole = {
	id: string;
	name: string;
	color?: string;
	assigned: boolean;
	manageable: boolean;
};

export const MEMBER_VOICE_MAX_VOLUME = 200;

export const MEMBER_VOICE_DEFAULT_VOLUME = 100;

export type MemberMenuVoice = {
	volume?: number;
	onVolumeChange?: (volume: number) => void;
	streamVolume?: number;
	onStreamVolumeChange?: (volume: number) => void;
	streamMuted?: boolean;
	onStreamMutedChange?: (muted: boolean) => void;
	selfMuted?: boolean;
	onSelfMutedChange?: (muted: boolean) => void;
	selfDeafened?: boolean;
	onSelfDeafenedChange?: (deafened: boolean) => void;
	onPreviewCamera?: () => void;
	showNonVideoParticipants?: boolean;
	onShowNonVideoParticipantsChange?: (show: boolean) => void;
	showOwnCamera?: boolean;
	onShowOwnCameraChange?: (show: boolean) => void;
	serverMuted?: boolean;
	onServerMutedChange?: (muted: boolean) => void;
	serverDeafened?: boolean;
	onServerDeafenedChange?: (deafened: boolean) => void;
	moveTargets?: MemberMenuVoiceChannel[];
	onMove?: (channelId: string) => void;
	onDisconnect?: () => void;
};

export type MemberMenuVoiceChannel = {
	id: string;
	name: string;
};

export type MemberMenuActions = DeveloperMenuActions & {
	voice?: MemberMenuVoice;
	onFullscreen?: () => void;
	onPopout?: () => void;
	onViewProfile?: () => void;
	roles?: MemberMenuRole[];
	onRoleChange?: (id: string, assigned: boolean) => void;
	onKick?: () => void;
	onBan?: () => void;
	blocked?: boolean;
	onBlock?: () => void;
	onUnblock?: () => void;
	onCopyDid?: () => void;
};

export const canEditMemberRoles = (actions: MemberMenuActions) => {
	return (
		!!actions.onRoleChange &&
		(actions.roles ?? []).some((role) => role.manageable)
	);
};

export const assignedRoleCount = (actions: MemberMenuActions) => {
	return (actions.roles ?? []).filter((role) => role.assigned).length;
};

const roleEntry = (
	id: string,
	actions: MemberMenuActions,
): DropdownMenuCheckboxEntry => {
	const role = () => {
		return actions.roles?.find((entry) => entry.id === id);
	};

	return {
		kind: "checkbox",
		get label() {
			return role()?.name ?? "";
		},
		get icon() {
			return <RoleColorDot color={role()?.color} />;
		},
		get checked() {
			return !!role()?.assigned;
		},
		get disabled() {
			return !role()?.manageable;
		},
		onChange: (checked) => actions.onRoleChange?.(id, checked),
	};
};

export const formatMemberVolume = (value: number) => {
	return `${Math.round(value)}%`;
};

const voiceSlider = (
	label: string,
	value: () => number | undefined,
	onChange: (value: number) => void,
): DropdownMenuEntry => {
	return {
		kind: "slider",
		label,
		get value() {
			return value() ?? MEMBER_VOICE_DEFAULT_VOLUME;
		},
		min: 0,
		max: MEMBER_VOICE_MAX_VOLUME,
		defaultValue: MEMBER_VOICE_DEFAULT_VOLUME,
		formatValue: formatMemberVolume,
		onChange,
	};
};

const voiceToggle = (
	label: string,
	icon: () => JSX.Element,
	checked: () => boolean | undefined,
	onChange: (checked: boolean) => void,
): DropdownMenuCheckboxEntry => {
	return {
		kind: "checkbox",
		label,
		get icon() {
			return icon();
		},
		get checked() {
			return !!checked();
		},
		onChange,
	};
};

const canMove = (voice: MemberMenuVoice) => {
	return !!voice.onMove && (voice.moveTargets?.length ?? 0) > 0;
};

const movableShape = (voice: MemberMenuVoice) => {
	return canMove(voice)
		? `:${(voice.moveTargets ?? []).map((target) => target.id).join(",")}`
		: "";
};

export const memberVoiceShape = (voice: MemberMenuVoice | undefined) => {
	return voice
		? [
				!!voice.onVolumeChange,
				!!voice.onStreamVolumeChange,
				!!voice.onStreamMutedChange,
				!!voice.onSelfMutedChange,
				!!voice.onSelfDeafenedChange,
				!!voice.onPreviewCamera,
				!!voice.onShowNonVideoParticipantsChange,
				!!voice.onShowOwnCameraChange,
				!!voice.onServerMutedChange,
				!!voice.onServerDeafenedChange,
				!!voice.onDisconnect,
			]
				.map(Number)
				.join("") + movableShape(voice)
		: "";
};

export const memberVoiceEntries = (
	name: string,
	actions: MemberMenuActions,
): MenuSection[] => {
	const voice = actions.voice;

	if (!voice) return [];

	const current = () => {
		return actions.voice ?? voice;
	};

	return [
		{
			label: "Voice",
			items: [
				voice.onVolumeChange &&
					voiceSlider(
						"Volume",
						() => current().volume,
						(value) => current().onVolumeChange?.(value),
					),
				voice.onStreamVolumeChange &&
					voiceSlider(
						"Stream volume",
						() => current().streamVolume,
						(value) => current().onStreamVolumeChange?.(value),
					),
				voice.onStreamMutedChange &&
					voiceToggle(
						"Mute stream",
						() => <VolumeCrossIcon />,
						() => current().streamMuted,
						(checked) => current().onStreamMutedChange?.(checked),
					),
				voice.onSelfMutedChange &&
					voiceToggle(
						"Mute",
						() => <MicrophoneSlashIcon />,
						() => current().selfMuted,
						(checked) => current().onSelfMutedChange?.(checked),
					),
				voice.onSelfDeafenedChange &&
					voiceToggle(
						"Deafen",
						() => <HeadphonesSlashIcon />,
						() => current().selfDeafened,
						(checked) => current().onSelfDeafenedChange?.(checked),
					),
				voice.onPreviewCamera && {
					label: "Preview camera",
					get icon() {
						return <CameraIcon />;
					},
					onSelect: () => current().onPreviewCamera?.(),
				},
				voice.onShowNonVideoParticipantsChange &&
					voiceToggle(
						"Show non-video participants",
						() => <UsersGroupRoundedIcon />,
						() => current().showNonVideoParticipants,
						(checked) => current().onShowNonVideoParticipantsChange?.(checked),
					),
				voice.onShowOwnCameraChange &&
					voiceToggle(
						"Show own camera",
						() => <MonitorCameraIcon />,
						() => current().showOwnCamera,
						(checked) => current().onShowOwnCameraChange?.(checked),
					),
			],
		},
		{
			items: [
				voice.onServerMutedChange &&
					voiceToggle(
						"Server mute",
						() => <MicrophoneSlashIcon />,
						() => current().serverMuted,
						(checked) => current().onServerMutedChange?.(checked),
					),
				voice.onServerDeafenedChange &&
					voiceToggle(
						"Server deafen",
						() => <HeadphonesSlashIcon />,
						() => current().serverDeafened,
						(checked) => current().onServerDeafenedChange?.(checked),
					),
				canMove(voice) && {
					kind: "submenu",
					label: "Move to",
					get icon() {
						return <TransferHorizontalIcon />;
					},
					items: (voice.moveTargets ?? []).map((target) => ({
						label: target.name,
						get icon() {
							return <VolumeIcon />;
						},
						onSelect: () => current().onMove?.(target.id),
					})),
				},
				voice.onDisconnect && {
					label: `Disconnect ${name} from voice`,
					get icon() {
						return <EndCallRoundedIcon />;
					},
					tone: "destructive",
					onSelect: () => current().onDisconnect?.(),
				},
			],
		},
	];
};

const blockEntry = (
	name: string,
	actions: MemberMenuActions,
): DropdownMenuEntry | undefined => {
	if (actions.blocked && actions.onUnblock) {
		return {
			label: `Unblock ${name}`,
			get icon() {
				return <UserCheckIcon />;
			},
			onSelect: actions.onUnblock,
		};
	}

	if (!actions.blocked && actions.onBlock) {
		return {
			label: `Block ${name}`,
			get icon() {
				return <UserBlockIcon />;
			},
			tone: "destructive",
			onSelect: actions.onBlock,
		};
	}

	return undefined;
};

export const memberMenuEntries = (
	name: string,
	actions: MemberMenuActions,
): DropdownMenuEntry[] => {
	return sectionEntries([
		...memberVoiceEntries(name, actions),
		{
			items: [
				actions.onFullscreen && {
					label: "Fullscreen",
					get icon() {
						return <FullScreenIcon />;
					},
					onSelect: () => actions.onFullscreen?.(),
				},
				actions.onPopout && {
					label: "Open in new window",
					get icon() {
						return <SquareArrowRightUpIcon />;
					},
					onSelect: () => actions.onPopout?.(),
				},
				actions.onViewProfile && {
					label: "View profile",
					get icon() {
						return <UserCircleIcon />;
					},
					onSelect: actions.onViewProfile,
				},
				canEditMemberRoles(actions) && {
					kind: "submenu",
					label: "Roles",
					get icon() {
						return <ShieldUserIcon />;
					},
					items: (actions.roles ?? []).map((role) =>
						roleEntry(role.id, actions),
					),
				},
			],
		},
		{
			items: [
				actions.onKick && {
					label: `Kick ${name}`,
					get icon() {
						return <UserMinusRoundedIcon />;
					},
					tone: "destructive",
					onSelect: actions.onKick,
				},
				actions.onBan && {
					label: `Ban ${name}`,
					get icon() {
						return <UserBlockRoundedIcon />;
					},
					tone: "destructive",
					onSelect: actions.onBan,
				},
			],
		},
		{
			items: [blockEntry(name, actions)],
		},
		{
			items: [
				developerEntry(
					{
						developerMode: actions.developerMode,
						onCopyAtUri: actions.onCopyDid,
						onShowInExplorer: actions.onShowInExplorer,
					},
					"Copy DID",
				),
			],
		},
	]);
};

export type MemberContextMenuProps = MemberMenuActions &
	TargetContextMenuProps & { name: string };

const menuShape = (props: MemberMenuActions & { name: string }) => {
	return [
		props.name,
		!!props.onFullscreen,
		!!props.onPopout,
		!!props.onViewProfile,
		canEditMemberRoles(props),
		(props.roles ?? []).map((role) => role.id).join("\n"),
		!!props.onKick,
		!!props.onBan,
		!!props.blocked,
		!!props.onBlock,
		!!props.onUnblock,
		!!props.onCopyDid,
		!!props.developerMode,
		!!props.onCopyAtUri,
		!!props.onShowInExplorer,
		memberVoiceShape(props.voice),
	].join("|");
};

export const MemberContextMenu = (props: MemberContextMenuProps) => {
	const shape = createMemo(() => menuShape(props));

	return (
		<EntryContextMenu
			label={`${props.name} options`}
			entries={() => {
				shape();

				return untrack(() => memberMenuEntries(props.name, props));
			}}
			disabled={props.disabled}
			onOpenChange={props.onOpenChange}
			class={props.class}
		>
			{props.children}
		</EntryContextMenu>
	);
};

export type MemberDropdownMenuProps = MemberMenuActions & {
	name: string;
	trigger?: JSX.Element;
	triggerAs?: ValidComponent;
	triggerClass?: string;
	triggerProps?: Record<string, unknown>;
	placement?: DropdownMenuPlacement;
	onOpenChange?: (open: boolean) => void;
};

export const MemberDropdownMenu = (props: MemberDropdownMenuProps) => {
	const shape = createMemo(() => menuShape(props));

	const entries = createMemo(() => {
		shape();

		return untrack(() => memberMenuEntries(props.name, props));
	});

	return (
		<DropdownMenu
			platform="desktop"
			label={`${props.name} options`}
			items={entries()}
			trigger={props.trigger}
			triggerAs={props.triggerAs}
			triggerClass={props.triggerClass}
			triggerProps={props.triggerProps}
			placement={props.placement ?? "bottom-end"}
			onOpenChange={props.onOpenChange}
		/>
	);
};
