import type {
	CategoryView,
	ChannelView,
	CommunityView,
} from "@colibri-social/sdk";
import { channelSlug, isVoiceChannel, spaceKey } from "../data/ids";
import type { DataStore } from "../data/store";

export const lastViewedChannel = (
	data: Pick<DataStore, "lastChannel">,
	community: CommunityView,
	channels: readonly ChannelView[],
) => {
	const slug = data.lastChannel(spaceKey(community));

	if (!slug) return undefined;

	const target = channels.find((channel) => channelSlug(channel) === slug);

	return target && !isVoiceChannel(target) ? target : undefined;
};

export const displayOrder = (
	channels: readonly ChannelView[],
	categories: readonly CategoryView[] | undefined,
): readonly ChannelView[] => {
	return categories
		? [
				...channels.filter((channel) => !channel.category),
				...categories.flatMap((category) => category.channels),
			]
		: channels;
};

export const topmostTextChannel = (
	channels: readonly ChannelView[],
	categories: readonly CategoryView[] | undefined,
) => {
	return displayOrder(channels, categories).find(
		(channel) => !isVoiceChannel(channel),
	);
};
