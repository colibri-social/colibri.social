import type { ChannelView, CommunityView, SpaceRef } from "@colibri-social/sdk";

export const spaceKey = (space: Pick<CommunityView, "did">) => {
	return space.did;
};

export const skeyOf = (space: SpaceRef | string) => {
	return space.slice(space.lastIndexOf("/") + 1);
};

export const channelSlug = (channel: Pick<ChannelView, "space">) => {
	return skeyOf(channel.space);
};

export const isVoiceChannel = (channel: Pick<ChannelView, "type">) => {
	return channel.type === "social.colibri.beta.channel.voice";
};
