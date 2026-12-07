import type { CommunityView, Did } from "@colibri-social/sdk";
import { createMemo } from "solid-js";
import { spaceKey } from "../../data/ids";
import { type DataStore, useData } from "../../data/store";
import type { Navigator } from "../../shell/stack";

export const SPACE_PERMISSIONS = {
	manage: "community.manage",
	delete: "community.delete",
	approvals: "approval.manage",
	unban: "member.unban",
	roles: "role.manage",
	createInvite: "invitation.create",
	deleteInvite: "invitation.delete",
} as const;

export const canInSpace = (
	community: CommunityView | undefined,
	permission: string,
) => {
	const viewer = community?.viewer;

	return !!viewer?.isOwner || !!viewer?.permissions?.includes(permission);
};

export const pendingJoinRequests = (
	data: DataStore,
	community: CommunityView | undefined,
) => {
	if (!community || !canInSpace(community, SPACE_PERMISSIONS.approvals)) {
		return undefined;
	}

	return data.access.pendingApplications(community.did) || undefined;
};

export const useAdminSpace = (space: string) => {
	const data = useData();
	const community = createMemo(() => data.spaceByKey(space));

	const missing = () => {
		return !data.communities.loading() && !community();
	};

	return {
		data,
		community,
		missing,
		can: (permission: string) => canInSpace(community(), permission),
	};
};

const neighborSpace = (list: readonly CommunityView[], did: Did) => {
	const index = list.findIndex((entry) => entry.did === did);

	if (index < 0) return undefined;

	return list[index + 1] ?? list[index - 1];
};

const closeSpaceLayers = (stack: Navigator, did: Did) => {
	const inside = stack
		.mounted()
		.findIndex((layer) => "space" in layer && layer.space === did);

	if (inside >= 0) stack.popTo(0);
};

const openSpace = (stack: Navigator, next: CommunityView | undefined) => {
	stack.setRoot({
		tab: "spaces",
		space: next ? spaceKey(next) : undefined,
	});
};

export const moveOffRemovedSpace = (
	stack: Navigator,
	previous: readonly CommunityView[],
	did: Did,
) => {
	closeSpaceLayers(stack, did);

	const root = stack.root();

	if (root.tab === "spaces" && root.space === did) {
		openSpace(stack, neighborSpace(previous, did));
	}
};

export const moveOffSpace = (data: DataStore, stack: Navigator, did: Did) => {
	const list = data.communities.value() ?? [];

	closeSpaceLayers(stack, did);

	const root = stack.root();

	if (root.tab !== "spaces") return;
	if (root.space && root.space !== did && data.spaceByKey(root.space)) return;

	openSpace(
		stack,
		neighborSpace(list, did) ?? list.find((entry) => entry.did !== did),
	);
};
