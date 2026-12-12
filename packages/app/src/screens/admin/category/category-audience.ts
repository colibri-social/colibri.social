import type { Audience } from "../channel/audience";

export const isRestricted = (audience: Audience | undefined) => {
	return (
		!!audience && (audience.roles.length > 0 || audience.members.length > 0)
	);
};

export const audienceWithCreator = (
	picked: Audience,
	creator: string,
	sees: (audience: Audience) => boolean,
): Audience => {
	if (!isRestricted(picked)) return { roles: [], members: [creator] };
	if (sees(picked) || picked.members.includes(creator)) return picked;

	return { ...picked, members: [...picked.members, creator] };
};
