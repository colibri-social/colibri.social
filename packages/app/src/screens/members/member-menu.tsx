import type { Did, MemberView, RoleView } from "@colibri-social/sdk";
import {
	copyText,
	type HideMessagesWindow,
	MemberActionDialog,
	MemberContextMenu,
	MemberDrawer,
	MemberDropdownMenu,
	type MemberMenuActions,
	type MemberMenuRole,
	recordExplorerHref,
	toast,
} from "@colibri-social/ui";
import {
	createContext,
	createMemo,
	createSignal,
	type JSX,
	type ParentProps,
	Show,
	useContext,
} from "solid-js";
import { displayNameOf } from "../../data/adapters/authors";
import { permissionFailureCopy } from "../../data/error-copy";
import {
	type MemberPermissions,
	memberPermissions,
} from "../../data/member-permissions";
import { isAssignableRole } from "../../data/role-flags";
import { type SpaceData, useData } from "../../data/store";
import { openInRecordExplorer } from "../../native/open-in-explorer";
import { whenOverlaysClosed } from "../channel/forward/overlay-wait";
import { useProfileSheet } from "../profile/profile-sheet";
import { PrimaryBadge } from "../profile/user-badges";
import { voiceMenuFor, withVoiceMenu } from "../voice/member-voice";
import { createBlockFlow } from "./block-flow";

type Target = { did: Did; space: string };

type MemberMenuApi = {
	open: (did: string, space: string) => void;
	actions: (target: Target) => MemberMenuActions;
	contextMenu: (
		did: string,
		space: string,
		row: JSX.Element,
		wrapperClass?: string,
		fullscreen?: () => (() => void) | undefined,
	) => JSX.Element;
	dropdown: (
		did: string,
		space: string,
		trigger: JSX.Element,
		triggerClass?: string,
	) => JSX.Element;
};

const MemberMenuContext = createContext<MemberMenuApi>({
	open: () => {},
	actions: () => ({}),
	contextMenu: (_did, _space, row) => row,
	dropdown: (_did, _space, trigger) => trigger,
});

export const useMemberMenu = () => {
	return useContext(MemberMenuContext);
};

type Moderation = "kick" | "ban";

type MemberState = {
	space: SpaceData;
	member: MemberView;
	roles: RoleView[];
	permissions: MemberPermissions;
};

export const MemberMenuProvider = (props: ParentProps) => {
	const data = useData();
	const profileSheet = useProfileSheet();
	const [target, setTarget] = createSignal<Target>();
	const [open, setOpen] = createSignal(false);
	const [moderation, setModeration] = createSignal<Moderation>();

	const [dialogPlatform, setDialogPlatform] = createSignal<
		"mobile" | "desktop"
	>("mobile");

	const [confirming, setConfirming] = createSignal(false);
	const blocking = createBlockFlow();

	const resolve = (
		current: Target | undefined = target(),
	): MemberState | undefined => {
		if (!current) return undefined;

		const community = data.spaceByKey(current.space);

		if (!community) return undefined;

		const space = data.space(community);
		const member = space.memberByDid(current.did);

		if (!member) return undefined;

		const roles = [...(space.roles.value() ?? [])].sort(
			(a, b) => b.position - a.position,
		);

		const permissions = memberPermissions({
			viewerDid: data.viewer.did,
			viewerIsOwner: !!community.viewer?.isOwner,
			viewerPermissions: community.viewer?.permissions ?? [],
			viewerRoles: community.viewer?.roles ?? [],
			targetDid: member.actor.did,
			targetRoles: member.roles,
			roles,
		});

		return { space, member, roles, permissions };
	};

	let latest: MemberState | undefined;

	const state = createMemo((): MemberState | undefined => {
		const next = resolve();
		const current = target();

		if (next) latest = next;
		else if (latest?.member.actor.did !== current?.did) latest = undefined;

		return latest;
	});

	const name = () => {
		const current = state();

		return current ? displayNameOf(current.member.actor, current.member) : "";
	};

	const menuRoles = (current = state()): MemberMenuRole[] => {
		if (!current) return [];

		return current.roles.filter(isAssignableRole).map((role) => ({
			id: role.rkey,
			name: role.name,
			color: role.color,
			assigned: current.member.roles.includes(role.rkey),
			manageable: current.permissions.manageableRoles.has(role.rkey),
		}));
	};

	const changeRole = (id: string, assigned: boolean, current = state()) => {
		if (!current) return;

		const roles = current.member.roles.filter((rkey) => rkey !== id);

		if (assigned) roles.push(id);

		current.space
			.setMemberRoles(current.member.actor.did, roles)
			.catch((error: unknown) => {
				const copy = permissionFailureCopy(error, "Couldn't update roles");

				toast.error(copy.title, { description: copy.description });
			});
	};

	const moderated = (kind: Moderation, label: string, hiding: boolean) => {
		if (kind === "kick") return `Kicked ${label}`;

		return hiding
			? `Banned ${label}. Their messages will be hidden shortly.`
			: `Banned ${label}`;
	};

	const confirmModeration = async (hideMessages?: HideMessagesWindow) => {
		const current = state();
		const kind = moderation();

		if (!current || !kind) return;

		const label = name();
		const did = current.member.actor.did;

		try {
			if (kind === "ban") await current.space.ban(did, hideMessages);
			else await current.space.kick(did);

			setConfirming(false);
			setOpen(false);
			toast.success(moderated(kind, label, kind === "ban" && !!hideMessages));
		} catch (error) {
			toast.error(kind === "kick" ? "Couldn't kick" : "Couldn't ban");

			throw error;
		}
	};

	const askModeration = (
		kind: Moderation,
		platform: "mobile" | "desktop" = "mobile",
	) => {
		setModeration(kind);
		setDialogPlatform(platform);
		void whenOverlaysClosed().then(() => setConfirming(true));
	};

	const desktopActions = (
		target: Target,
	): MemberMenuActions & { name: string; disabled: boolean } => {
		const current = createMemo(() => resolve(target));

		const label = () => {
			const value = current();

			return value ? displayNameOf(value.member.actor, value.member) : "";
		};

		const moderate = (kind: Moderation) => {
			setTarget(target);
			askModeration(kind, "desktop");
		};

		return withVoiceMenu(data, target, {
			get name() {
				return label();
			},
			get disabled() {
				return !current();
			},
			onViewProfile: () => profileSheet.open(target.did, target.space),
			get roles() {
				return menuRoles(current());
			},
			onRoleChange: (id, assigned) => changeRole(id, assigned, current()),
			get onKick() {
				return current()?.permissions.canKick
					? () => moderate("kick")
					: undefined;
			},
			get onBan() {
				return current()?.permissions.canBan
					? () => moderate("ban")
					: undefined;
			},
			get blocked() {
				return blocking.isBlocked(target.did);
			},
			get onBlock() {
				return blocking.canBlock(target.did)
					? () => blocking.ask(target.did, label())
					: undefined;
			},
			get onUnblock() {
				return blocking.canBlock(target.did)
					? () => void blocking.unblock(target.did, label())
					: undefined;
			},
			get developerMode() {
				return data.controls().developerMode;
			},
			onCopyDid: () =>
				void copyText(target.did).then(() =>
					toast.success(`DID for ${label()} copied`),
				),
			onShowInExplorer: () => openInRecordExplorer(target.did),
		});
	};

	const DesktopMenu = (props: {
		target: Target;
		class?: string;
		onFullscreen?: () => void;
		children: JSX.Element;
	}) => {
		return (
			<MemberContextMenu
				{...desktopActions(props.target)}
				class={props.class}
				onFullscreen={props.onFullscreen}
			>
				{props.children}
			</MemberContextMenu>
		);
	};

	const DesktopDropdown = (props: {
		target: Target;
		triggerClass?: string;
		children: JSX.Element;
	}) => {
		const actions = desktopActions(props.target);

		return (
			<MemberDropdownMenu
				{...actions}
				trigger={props.children}
				triggerClass={props.triggerClass}
				triggerProps={{ disabled: actions.disabled }}
			/>
		);
	};

	const api: MemberMenuApi = {
		open: (did, space) => {
			setTarget({ did: did as Did, space });
			void whenOverlaysClosed().then(() => setOpen(true));
		},
		actions: desktopActions,
		contextMenu: (did, space, row, wrapperClass, fullscreen) => (
			<DesktopMenu
				target={{ did: did as Did, space }}
				class={wrapperClass}
				onFullscreen={fullscreen?.()}
			>
				{row}
			</DesktopMenu>
		),
		dropdown: (did, space, trigger, triggerClass) => (
			<DesktopDropdown
				target={{ did: did as Did, space }}
				triggerClass={triggerClass}
			>
				{trigger}
			</DesktopDropdown>
		),
	};

	return (
		<MemberMenuContext.Provider value={api}>
			{props.children}
			<blocking.Dialog />
			<Show when={state()}>
				{(current) => (
					<>
						<MemberDrawer
							voice={voiceMenuFor(data, target())}
							open={open()}
							onOpenChange={setOpen}
							name={name()}
							handle={current().member.actor.handle}
							avatarSrc={current().member.actor.avatar}
							avatarSeed={current().member.actor.did}
							badge={
								<PrimaryBadge profile={current().member.actor} size="sm" />
							}
							onViewProfile={() => {
								const value = target();

								if (value) profileSheet.open(value.did, value.space);
							}}
							roles={menuRoles()}
							onRoleChange={changeRole}
							onKick={
								current().permissions.canKick
									? () => askModeration("kick")
									: undefined
							}
							onBan={
								current().permissions.canBan
									? () => askModeration("ban")
									: undefined
							}
							blocked={blocking.isBlocked(current().member.actor.did)}
							onBlock={
								blocking.canBlock(current().member.actor.did)
									? () => blocking.ask(current().member.actor.did, name())
									: undefined
							}
							onUnblock={
								blocking.canBlock(current().member.actor.did)
									? () =>
											void blocking.unblock(current().member.actor.did, name())
									: undefined
							}
							onCopyDid={() =>
								void copyText(current().member.actor.did).then(() =>
									toast.success(`DID for ${name()} copied`),
								)
							}
							developerMode={data.controls().developerMode}
							developer={{
								copyLabel: "Copy DID",
								copyValue: current().member.actor.did,
								explorerHref: recordExplorerHref(current().member.actor.did),
							}}
						/>
						<Show when={moderation()}>
							{(kind) => (
								<MemberActionDialog
									open={confirming()}
									onOpenChange={setConfirming}
									kind={kind()}
									name={name()}
									platform={dialogPlatform()}
									requiresApproval={
										!!current().space.community.requiresApprovalToJoin
									}
									onConfirm={confirmModeration}
								/>
							)}
						</Show>
					</>
				)}
			</Show>
		</MemberMenuContext.Provider>
	);
};
