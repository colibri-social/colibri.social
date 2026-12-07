import type { MemberView, RoleView } from "@colibri-social/sdk";
import {
	isRoleBadgeIconName,
	type RoleBadgeValue,
	type RoleIdentity,
} from "@colibri-social/ui";
import { isDefaultRole } from "./role-flags";

export { isDefaultRole };

const ICON_BADGE = "social.colibri.beta.community.defs#roleIconBadge";
const IMAGE_BADGE = "social.colibri.beta.community.defs#roleImageBadgeView";
const EMOJI_BADGE = "social.colibri.beta.community.defs#roleEmojiBadgeView";

type WireRoleBadge = {
	$type?: string;
	icon?: string;
	color?: string;
	image?: string;
	emoji?: string;
	customEmoji?: { uri?: string };
	name?: string;
};

const emojiBadge = (badge: WireRoleBadge): RoleBadgeValue | undefined => {
	const uri = badge.customEmoji?.uri;

	if (uri) {
		return badge.image
			? {
					kind: "emoji",
					custom: { id: uri, name: badge.name ?? "", src: badge.image },
				}
			: undefined;
	}

	return badge.emoji ? { kind: "emoji", emoji: badge.emoji } : undefined;
};

export const roleBadge = (role: RoleView): RoleBadgeValue | undefined => {
	const badge = role.badge as WireRoleBadge | undefined;

	if (!badge) return undefined;

	if (badge.$type === EMOJI_BADGE || badge.emoji || badge.customEmoji) {
		return emojiBadge(badge);
	}

	if (badge.$type === IMAGE_BADGE || badge.image) {
		return badge.image ? { kind: "image", url: badge.image } : undefined;
	}

	if (badge.$type === ICON_BADGE || badge.icon) {
		if (!badge.icon || !isRoleBadgeIconName(badge.icon)) return undefined;

		return { kind: "icon", name: badge.icon, color: badge.color };
	}

	return undefined;
};

export const roleIdentity = (role: RoleView): RoleIdentity => {
	return {
		id: role.rkey,
		name: role.name,
		color: role.color,
		badge: roleBadge(role),
	};
};

export const isVisibleRole = (role: RoleView) => {
	return !role.protected;
};

const isHoistableRole = (role: RoleView) => {
	return isVisibleRole(role) && !isDefaultRole(role);
};

export const hoistableRoles = (roles: readonly RoleView[]) => {
	return roles.filter(isHoistableRole);
};

export const rolesOf = (
	member: MemberView | undefined,
	roles: Iterable<RoleView>,
) => {
	if (!member) return [];

	return [...roles]
		.filter((role) => {
			return (
				isVisibleRole(role) &&
				(isDefaultRole(role) || member.roles.includes(role.rkey))
			);
		})
		.sort((a, b) => b.position - a.position);
};

const tintedBadge = (
	badge: RoleBadgeValue,
	color: string | undefined,
): RoleBadgeValue => {
	return badge.kind === "icon" && !badge.color && color
		? { ...badge, color }
		: badge;
};

export const displayRoleIdentity = (
	ranked: readonly RoleView[],
): RoleIdentity | undefined => {
	const colored = ranked.find((role) => !!role.color);
	const badged = ranked.find((role) => !!roleBadge(role));
	const badge = badged && roleBadge(badged);

	if (!badged || !badge) return colored ? roleIdentity(colored) : undefined;

	return {
		id: badged.rkey,
		name: badged.name,
		color: colored?.color,
		badge: tintedBadge(badge, badged.color || undefined),
	};
};

export const topHoistedRole = (roles: readonly RoleView[]) => {
	return roles.find((role) => isHoistableRole(role) && role.hoisted);
};
