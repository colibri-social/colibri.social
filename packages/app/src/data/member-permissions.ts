import type { RoleView } from "@colibri-social/sdk";

export type MemberPermissionInput = {
	viewerDid: string;
	viewerIsOwner: boolean;
	viewerPermissions: readonly string[];
	viewerRoles: readonly string[];
	targetDid: string;
	targetRoles: readonly string[];
	roles: readonly RoleView[];
};

export type MemberPermissions = {
	manageableRoles: ReadonlySet<string>;
	canKick: boolean;
	canBan: boolean;
};

export const rankOf = (
	memberRoles: readonly string[],
	roles: readonly RoleView[],
	isOwner = false,
) => {
	if (isOwner) return Number.POSITIVE_INFINITY;

	let rank = Number.NEGATIVE_INFINITY;

	for (const role of roles) {
		if (!memberRoles.includes(role.rkey)) continue;
		if (role.protected) return Number.POSITIVE_INFINITY;

		rank = Math.max(rank, role.position);
	}

	return rank;
};

const ADMINISTRATOR = "community.admin";

const protectedFloor = (roles: readonly RoleView[]) => {
	const positions = roles
		.filter((role) => role.protected)
		.map((role) => role.position);

	return positions.length === 0
		? Number.POSITIVE_INFINITY
		: Math.min(...positions);
};

export const viewerRankOf = (
	memberRoles: readonly string[],
	roles: readonly RoleView[],
	isOwner = false,
) => {
	const rank = rankOf(memberRoles, roles, isOwner);

	const administrator = roles.some(
		(role) =>
			memberRoles.includes(role.rkey) &&
			(role.permissions ?? []).includes(ADMINISTRATOR),
	);

	return administrator ? Math.max(rank, protectedFloor(roles)) : rank;
};

export const memberPermissions = (
	input: MemberPermissionInput,
): MemberPermissions => {
	const allowed = (permission: string) => {
		return input.viewerIsOwner || input.viewerPermissions.includes(permission);
	};

	const viewerRank = viewerRankOf(
		input.viewerRoles,
		input.roles,
		input.viewerIsOwner,
	);

	const targetRank = rankOf(input.targetRoles, input.roles);
	const self = input.viewerDid === input.targetDid;
	const outranks = !self && viewerRank > targetRank;

	const reachable = self || input.viewerIsOwner || viewerRank > targetRank;

	const manageableRoles = new Set(
		allowed("role.manage") && reachable
			? input.roles
					.filter((role) => !role.protected && role.position < viewerRank)
					.map((role) => role.rkey)
			: [],
	);

	return {
		manageableRoles,
		canKick: outranks && allowed("member.kick"),
		canBan: outranks && allowed("member.ban"),
	};
};

export const canModerateVoice = (input: MemberPermissionInput): boolean => {
	if (input.viewerDid === input.targetDid) return false;

	if (
		!input.viewerIsOwner &&
		!input.viewerPermissions.includes("voice.moderate")
	) {
		return false;
	}

	return (
		viewerRankOf(input.viewerRoles, input.roles, input.viewerIsOwner) >
		rankOf(input.targetRoles, input.roles)
	);
};
