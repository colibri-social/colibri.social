import {
	CHANNEL_PERMISSIONS,
	type ChannelPermission,
} from "@colibri-social/lexicons";
import type {
	CategoryView,
	ChannelView,
	CommunityView,
	Did,
	PermissionOverride,
	RoleView,
} from "@colibri-social/sdk";
import { VOICE_CHANNEL } from "@colibri-social/sdk";

export type { ChannelPermission };

type Answer = "allow" | "deny" | undefined;

export type OverrideScope = {
	permissionOverrides?: readonly PermissionOverride[];
};

export type PermissionHolder = {
	did: Did;
	roles: readonly string[];
	owner?: boolean;
};

export type SpaceRoles = readonly RoleView[];

export const BASELINE_PERMISSIONS: readonly string[] = [
	"channel.view",
	"message.send",
	"message.react",
	"message.attach",
	"voice.connect",
];

const ADMINISTRATOR = "community.admin";

const TEXT_POSTING: readonly ChannelPermission[] = ["message.send"];

const VOICE_POSTING: readonly ChannelPermission[] = [
	"message.send",
	"voice.chat",
];

export const postingPermissions = (
	channel: Pick<ChannelView, "type">,
): readonly ChannelPermission[] => {
	return channel.type === VOICE_CHANNEL ? VOICE_POSTING : TEXT_POSTING;
};

const answerOf = (
	override: PermissionOverride | undefined,
	permission: string,
): Answer => {
	if (override?.deny?.includes(permission)) return "deny";
	if (override?.allow?.includes(permission)) return "allow";

	return undefined;
};

const heldRoles = (holder: PermissionHolder, roles: SpaceRoles) => {
	return roles.filter(
		(role) => role.default || holder.roles.includes(role.rkey),
	);
};

const applyAnswer = (inherited: boolean, answer: Answer) => {
	return answer ? answer === "allow" : inherited;
};

const roleAnswer = (
	held: readonly RoleView[],
	overrides: readonly PermissionOverride[],
	permission: string,
): Answer => {
	const answers = held.map((role) =>
		answerOf(
			overrides.find((override) => override.role === role.rkey),
			permission,
		),
	);

	if (answers.includes("allow")) return "allow";
	if (answers.includes("deny")) return "deny";

	return undefined;
};

const scopeAllows = (
	holder: PermissionHolder,
	held: readonly RoleView[],
	scope: OverrideScope | undefined,
	permission: string,
	inherited: boolean,
) => {
	const overrides = scope?.permissionOverrides ?? [];

	if (overrides.length === 0) return inherited;

	const everyone = held.filter((role) => role.default);
	const others = held.filter((role) => !role.default);

	const personal = answerOf(
		overrides.find((override) => override.member === holder.did),
		permission,
	);

	const afterEveryone = applyAnswer(
		inherited,
		roleAnswer(everyone, overrides, permission),
	);

	const afterRoles = applyAnswer(
		afterEveryone,
		roleAnswer(others, overrides, permission),
	);

	return applyAnswer(afterRoles, personal);
};

const holdsBase = (
	held: readonly RoleView[],
	roles: SpaceRoles,
	permission: string,
) => {
	if (held.some((role) => role.permissions?.includes(permission))) return true;
	if (!BASELINE_PERMISSIONS.includes(permission)) return false;

	return !roles.some((role) => role.default);
};

const isPrivileged = (holder: PermissionHolder, held: readonly RoleView[]) => {
	if (holder.owner) return true;

	return held.some(
		(role) => role.protected || role.permissions?.includes(ADMINISTRATOR),
	);
};

export type BasePermission = (permission: string) => boolean;

export const holderCan = (
	holder: PermissionHolder,
	roles: SpaceRoles,
	permission: string,
	channel: OverrideScope,
	category?: OverrideScope,
	base?: BasePermission,
): boolean => {
	const held = heldRoles(holder, roles);

	if (isPrivileged(holder, held)) return true;

	const holds = base ?? ((key: string) => holdsBase(held, roles, key));

	const allowedIn = (key: string) => {
		const inherited = scopeAllows(holder, held, category, key, holds(key));

		return scopeAllows(holder, held, channel, key, inherited);
	};

	if (!allowedIn("channel.view")) return false;

	return allowedIn(permission);
};

export const holderPermissions = (
	holder: PermissionHolder,
	roles: SpaceRoles,
	channel: ChannelView,
	category?: OverrideScope,
	base?: BasePermission,
): ChannelPermission[] => {
	return CHANNEL_PERMISSIONS.filter((permission) =>
		holderCan(holder, roles, permission, channel, category, base),
	);
};

const defaultViewAnswer = (
	scope: OverrideScope | undefined,
	roles: SpaceRoles,
): Answer => {
	const fallback = roles.find((role) => role.default);

	if (!fallback) return undefined;

	return answerOf(
		scope?.permissionOverrides?.find(
			(override) => override.role === fallback.rkey,
		),
		"channel.view",
	);
};

export const isPrivateCategory = (
	category: OverrideScope | undefined,
	roles: SpaceRoles,
) => {
	return defaultViewAnswer(category, roles) === "deny";
};

export const isPrivateChannel = (
	channel: ChannelView,
	category: OverrideScope | undefined,
	roles: SpaceRoles,
) => {
	const answer =
		defaultViewAnswer(channel, roles) ?? defaultViewAnswer(category, roles);

	return answer === "deny";
};

export const canReadChannel = (
	channel: ChannelView,
	category: CategoryView | undefined,
	roles: SpaceRoles,
	holder: PermissionHolder,
) => {
	return holderCan(holder, roles, "channel.view", channel, category);
};

export const viewerSees = (
	community: CommunityView | undefined,
	did: Did,
	roles: SpaceRoles,
	scope: OverrideScope,
	category?: OverrideScope,
) => {
	if (!community) return true;

	const holder = {
		did,
		roles: community.viewer.roles ?? [],
		owner: community.viewer.isOwner,
	};

	return holderCan(holder, roles, "channel.view", scope, category);
};

export const viewerCan = (
	community: CommunityView | undefined,
	channel: ChannelView | undefined,
	permission: ChannelPermission,
) => {
	if (community?.viewer.isOwner) return true;

	if (channel?.viewer.permissions) {
		return channel.viewer.permissions.includes(permission);
	}

	return !!community?.viewer.permissions?.includes(permission);
};

const listsReact = (permissions: readonly string[] | undefined) => {
	return !!permissions?.includes("message.react");
};

export const viewerCanReact = (
	community: CommunityView | undefined,
	channel: ChannelView | undefined,
	channels: readonly ChannelView[],
	fallback: boolean,
) => {
	const known =
		listsReact(community?.viewer.permissions) ||
		channels.some((entry) => listsReact(entry.viewer.permissions));

	if (!known) return fallback;
	if (!viewerCan(community, channel, "message.react")) return false;
	if (channel?.type !== VOICE_CHANNEL) return true;

	return viewerCan(community, channel, "voice.chat");
};
