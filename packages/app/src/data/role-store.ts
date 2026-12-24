import { PERMISSIONS } from "@colibri-social/lexicons";
import type {
	CommunityView,
	Did,
	MemberView,
	RoleView,
} from "@colibri-social/sdk";
import { compareRoles, isDefaultRole } from "./role-flags";
import type { CreateRoleInput, DataSource, UpdateRoleInput } from "./source";

export type RoleDraft = Omit<CreateRoleInput, "community">;
export type RolePatch = Omit<UpdateRoleInput, "community" | "role">;

export type RoleActions = {
	createRole: (draft: RoleDraft) => Promise<RoleView>;
	updateRole: (rkey: string, patch: RolePatch) => Promise<RoleView>;
	deleteRole: (rkey: string) => Promise<void>;
	reorderRoles: (ids: readonly string[]) => Promise<void>;
	setRoleBadgeImage: (rkey: string, file: File) => Promise<RoleView>;
};

type Updatable<T> = {
	value: () => T | undefined;
	update: (change: (current: T) => T) => void;
};

const ADMINISTRATOR = "community.admin";
const OWNER_ONLY: readonly string[] = ["community.delete"];

const sortRoles = (roles: readonly RoleView[]) => {
	return [...roles].sort(compareRoles);
};

export const upsertRole = (roles: readonly RoleView[], next: RoleView) => {
	const exists = roles.some((role) => role.rkey === next.rkey);

	return sortRoles(
		exists
			? roles.map((role) => (role.rkey === next.rkey ? next : role))
			: [...roles, next],
	);
};

export const withoutRole = (roles: readonly RoleView[], rkey: string) => {
	return roles.filter((role) => role.rkey !== rkey);
};

export const stripRole = (members: readonly MemberView[], rkey: string) => {
	return members.map((member) =>
		member.roles?.includes(rkey)
			? { ...member, roles: member.roles.filter((entry) => entry !== rkey) }
			: member,
	);
};

export const expandAdministrator = (permissions: readonly string[]) => {
	if (!permissions.includes(ADMINISTRATOR)) return [...permissions];

	return PERMISSIONS.filter((key) => !OWNER_ONLY.includes(key));
};

export const viewerFrom = (
	view: CommunityView,
	roles: readonly RoleView[],
	viewerRoles?: readonly string[],
): CommunityView => {
	const held = (viewerRoles ?? view.viewer.roles ?? []).filter((rkey) =>
		roles.some((role) => role.rkey === rkey),
	);

	const heldRoles = roles.filter((role) => held.includes(role.rkey));
	const granted = [...new Set(heldRoles.flatMap((role) => role.permissions))];

	const isOwner = viewerRoles
		? heldRoles.some((role) => role.protected)
		: view.viewer.isOwner;

	const permissions = isOwner ? [...PERMISSIONS] : expandAdministrator(granted);

	return {
		...view,
		viewer: { ...view.viewer, isOwner, roles: held, permissions },
	};
};

export const reorderedPositions = (ordered: readonly RoleView[]) => {
	const slots = ordered
		.map((role) => role.position)
		.sort((left, right) => right - left);

	return slots.reduce<number[]>((positions, slot, index) => {
		const above = positions[index - 1];

		positions.push(above === undefined ? slot : Math.min(slot, above - 1));

		return positions;
	}, []);
};

export type RolePlacement = {
	position: number;
	membersPosition?: number;
};

export const newRolePlacement = (roles: readonly RoleView[]): RolePlacement => {
	const members = roles.find(isDefaultRole);

	const others = roles.filter(
		(role) => !role.protected && !isDefaultRole(role),
	);

	const lowest = Math.min(...others.map((role) => role.position));

	if (!members) {
		return { position: others.length > 0 ? lowest - 1 : 0 };
	}

	if (others.length === 0) return { position: members.position + 1 };
	if (lowest - 1 > members.position) return { position: lowest - 1 };

	return { position: lowest - 1, membersPosition: lowest - 2 };
};

export const countChange = (
	roles: readonly RoleView[],
	before: readonly string[],
	after: readonly string[],
) => {
	return roles.map((role) => {
		const had = before.includes(role.rkey);
		const has = after.includes(role.rkey);

		if (had === has) return role;

		return {
			...role,
			memberCount: Math.max(0, (role.memberCount ?? 0) + (has ? 1 : -1)),
		};
	});
};

export const createRoleActions = (options: {
	source: DataSource;
	community: Did;
	roles: Updatable<RoleView[]>;
	members: Updatable<MemberView[]>;
	syncViewer: () => void;
}): RoleActions => {
	const { source, community, roles, members, syncViewer } = options;

	const settle = (role: RoleView) => {
		roles.update((list) => upsertRole(list, role));
		syncViewer();

		return role;
	};

	const restore = (previous: RoleView[] | undefined) => {
		if (previous) roles.update(() => previous);

		syncViewer();
	};

	const createRole = async (draft: RoleDraft) => {
		const current = roles.value() ?? [];
		const placement = newRolePlacement(current);
		const members = current.find(isDefaultRole);

		if (members && placement.membersPosition !== undefined) {
			await updateRole(members.rkey, { position: placement.membersPosition });
		}

		const created = await source.createRole({
			...draft,
			community,
			position: draft.position ?? placement.position,
		});

		return settle(created);
	};

	const updateRole = async (rkey: string, patch: RolePatch) => {
		const previous = roles.value();
		const current = previous?.find((role) => role.rkey === rkey);

		if (current) {
			const optimistic: RoleView = { ...current };

			if (patch.name !== undefined) optimistic.name = patch.name;

			if (patch.color !== undefined) {
				if (patch.color) optimistic.color = patch.color;
				else delete optimistic.color;
			}

			if (patch.permissions) optimistic.permissions = patch.permissions;
			if (patch.position !== undefined) optimistic.position = patch.position;
			if (patch.hoisted !== undefined) optimistic.hoisted = patch.hoisted;

			if (patch.mentionable !== undefined) {
				optimistic.mentionable = patch.mentionable;
			}

			if (patch.removeBadge && !patch.badge) delete optimistic.badge;

			roles.update((list) => upsertRole(list, optimistic));
			syncViewer();
		}

		try {
			return settle(
				await source.updateRole({ ...patch, community, role: rkey }),
			);
		} catch (error) {
			restore(previous);

			throw error;
		}
	};

	const deleteRole = async (rkey: string) => {
		const previousRoles = roles.value();
		const previousMembers = members.value();

		roles.update((list) => withoutRole(list, rkey));
		members.update((list) => stripRole(list, rkey));
		syncViewer();

		try {
			await source.deleteRole({ community, role: rkey });
		} catch (error) {
			if (previousMembers) members.update(() => previousMembers);

			restore(previousRoles);

			throw error;
		}
	};

	const reorderRoles = async (ids: readonly string[]) => {
		const previous = roles.value();

		if (!previous) return;

		const byKey = new Map(previous.map((role) => [role.rkey, role]));

		const ordered = ids
			.map((id) => byKey.get(id))
			.filter(
				(role): role is RoleView =>
					!!role && !role.protected && !isDefaultRole(role),
			);

		const positions = reorderedPositions(ordered);

		const changes = ordered
			.map((role, index) => ({ role, position: positions[index] as number }))
			.filter(({ role, position }) => role.position !== position);

		if (changes.length === 0) return;

		const lowest = Math.min(...positions);
		const members = previous.find(isDefaultRole);

		if (members && members.position >= lowest) {
			await updateRole(members.rkey, { position: lowest - 1 });
		}

		const before = roles.value();

		const moved = new Map(
			changes.map(({ role, position }) => [role.rkey, position]),
		);

		roles.update((list) =>
			sortRoles(
				list.map((role) => {
					const position = moved.get(role.rkey);

					return position === undefined ? role : { ...role, position };
				}),
			),
		);

		try {
			for (const { role, position } of changes) {
				const saved = await source.updateRole({
					community,
					role: role.rkey,
					position,
				});

				roles.update((list) => upsertRole(list, saved));
			}
		} catch (error) {
			restore(before);

			throw error;
		}
	};

	const setRoleBadgeImage = async (rkey: string, file: File) => {
		return settle(
			await source.putRoleBadgeImage({ community, role: rkey, file }),
		);
	};

	return {
		createRole,
		updateRole,
		deleteRole,
		reorderRoles,
		setRoleBadgeImage,
	};
};
