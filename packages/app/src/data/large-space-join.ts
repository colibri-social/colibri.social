import type { NotificationLevel } from "@colibri-social/sdk/preferences";

export const LARGE_SPACE_MEMBERS = 75;

export const levelOnJoin = (input: {
	memberCount: number | undefined;
	quietLargeSpaces: boolean;
	ownLevel: NotificationLevel | undefined;
}): NotificationLevel | undefined => {
	if (!input.quietLargeSpaces || input.ownLevel !== undefined) return undefined;
	if ((input.memberCount ?? 0) <= LARGE_SPACE_MEMBERS) return undefined;

	return "mentionsAndReplies";
};
