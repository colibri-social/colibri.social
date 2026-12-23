import { SPACE_URI_PREFIX } from "@colibri-social/lib";
import type {
	ChannelView,
	CommunityView,
	Did,
	SpaceRef,
} from "@colibri-social/sdk";

export const spaceKey = (space: Pick<CommunityView, "did">) => {
	return space.did;
};

export const skeyOf = (space: SpaceRef | string) => {
	return space.slice(space.lastIndexOf("/") + 1);
};

export const threadRef = (community: Did, thread: string) => {
	return `${SPACE_URI_PREFIX}${community}/social.colibri.beta.channel.thread/${thread}` as SpaceRef;
};

export const channelSlug = (channel: Pick<ChannelView, "space">) => {
	return skeyOf(channel.space);
};

export const isVoiceChannel = (channel: Pick<ChannelView, "type">) => {
	return channel.type === "social.colibri.beta.channel.voice";
};
