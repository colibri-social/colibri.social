import type { MemberView, Presence, RoleView } from "@colibri-social/sdk";
import type { HoistedRole, Member } from "@colibri-social/ui";
import { memberActivityOf } from "../../data/activity";
import { displayNameOf } from "../../data/adapters/authors";
import { uiPresence } from "../../data/adapters/presence";
import { type StatusEmojiLookup, uiStatus } from "../../data/adapters/status";
import {
	displayRoleIdentity,
	hoistableRoles,
	roleIdentity,
	rolesOf,
	topHoistedRole,
} from "../../data/roles";

export { uiPresence };

export const toListMember = (
	member: MemberView,
	options: {
		roles: Iterable<RoleView>;
		presence: Presence | undefined;
		ownerRole?: string;
		emoji?: StatusEmojiLookup;
	},
): Member => {
	const roles = rolesOf(member, options.roles);
	const hoisted = topHoistedRole(roles);
	const status = uiStatus(options.presence?.status, options.emoji);

	return {
		id: member.actor.did,
		name: displayNameOf(member.actor, member),
		avatarSrc: member.actor.avatar,
		presence: uiPresence(options.presence),
		status: status?.text,
		statusEmoji: status?.emoji,
		statusCustomEmoji: status?.customEmoji,
		statusShowWhileOffline: status?.showWhileOffline,
		role: displayRoleIdentity(roles),
		hoistedRoleId: hoisted?.rkey,
		bot: member.actor.isBot,
		owner: options.ownerRole ? member.roles.includes(options.ownerRole) : false,
		activity: memberActivityOf(options.presence),
	};
};

export const hoistedRoles = (roles: readonly RoleView[]): HoistedRole[] => {
	return hoistableRoles(roles)
		.filter((role) => role.hoisted)
		.sort((a, b) => b.position - a.position)
		.map((role) => ({ ...roleIdentity(role), id: role.rkey }));
};
