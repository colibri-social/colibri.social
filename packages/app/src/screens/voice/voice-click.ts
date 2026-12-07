import { type ChannelView, VOICE_CHANNEL } from "@colibri-social/sdk";
import { channelSlug } from "../../data/ids";
import { voice } from "../../data/voice";
import type { Navigator } from "../../shell/stack";

const isConnectedHere = (channelUri: string) => {
	return (
		voice.current()?.channel === channelUri &&
		voice.connection().state === "connected"
	);
};

export const canJoinVoice = (channel: ChannelView) => {
	return channel.viewer.permissions?.includes("voice.connect") ?? true;
};

export const clickVoiceChannel = (options: {
	space: string;
	channel: ChannelView;
	stack: Navigator;
	confirmJoin: boolean;
}) => {
	const { space, channel, stack } = options;
	const inCall = voice.current()?.channel === channel.space;

	if (!channel.viewer.canRead && !inCall) return;

	if (
		!isConnectedHere(channel.space) &&
		!options.confirmJoin &&
		canJoinVoice(channel)
	) {
		voice.join({ space, channel: channel.space });

		return;
	}

	stack.push({
		kind: "chat",
		channelType: VOICE_CHANNEL,
		space,
		channel: channelSlug(channel),
	});
};
