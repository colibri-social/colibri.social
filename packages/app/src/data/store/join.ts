import type { CommunityView, Did } from "@colibri-social/sdk";
import type { createAccessStore } from "../access-store";
import { levelOnJoin } from "../large-space-join";
import type { createSpaceNotificationPrefs } from "../notifications";
import type { DataSource } from "../source";
import type { MutableLoad } from "./types";

type JoinDeps = {
	source: DataSource;
	communities: MutableLoad<CommunityView[]>;
	spaceNotifications: ReturnType<typeof createSpaceNotificationPrefs>;
};

export const withJoinRefresh = (
	accessStore: ReturnType<typeof createAccessStore>,
	deps: JoinDeps,
) => {
	return {
		...accessStore,
		join: async (community: Did, invitation?: string, memberCount?: number) => {
			const result = await accessStore.join(community, invitation);

			const level = levelOnJoin({
				memberCount,
				quietLargeSpaces: deps.source.preferences.client().quietLargeSpaces,
				ownLevel: deps.spaceNotifications.ownLevel(community),
			});

			if (level) deps.spaceNotifications.setLevel(community, level);

			if (result.status === "joined") await deps.communities.refresh();

			return result;
		},
	};
};
