import type { RoleView } from "@colibri-social/sdk";

export const isDefaultRole = (role: RoleView) => {
	return role.default === true;
};

export const isMentionableRole = (role: RoleView) => {
	return role.mentionable === true && !role.protected && !isDefaultRole(role);
};

export const isAssignableRole = (role: RoleView) => {
	return !role.protected && !isDefaultRole(role);
};

export const compareRoles = (a: RoleView, b: RoleView) => {
	const pinned = Number(isDefaultRole(a)) - Number(isDefaultRole(b));

	return pinned !== 0 ? pinned : b.position - a.position;
};
