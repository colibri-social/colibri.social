import type { RoleView } from "@colibri-social/sdk";
import {
	type ProfileData,
	type ProfileRole,
	RoleBadge,
} from "@colibri-social/ui";
import { roleIdentity } from "../../data/roles";
import { roleAtUri, withRecordMenu } from "../../screen/record-menu";

export const profileRolesOf = (
	roles: readonly RoleView[],
	community: string | undefined,
): ProfileRole[] => {
	return roles.map((role) => {
		const identity = roleIdentity(role);

		return {
			name: role.name,
			uri: community ? roleAtUri(community, role.rkey) : undefined,
			color: role.color,
			icon: identity.badge ? <RoleBadge role={identity} /> : undefined,
		};
	});
};

export const profileRoleMenu = (enabled: boolean): ProfileData["wrapRole"] => {
	if (!enabled) return undefined;

	return (role, chip) =>
		withRecordMenu(role.uri, chip, {
			label: `${role.name} role developer options`,
		});
};
