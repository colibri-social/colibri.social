import { isThreadSpace, spaceAuthority } from "@colibri-social/lib";
import {
	type ChannelView,
	type CommunityView,
	type ForwardView,
	VOICE_CHANNEL,
} from "@colibri-social/sdk";
import type { ForwardSource } from "@colibri-social/ui";
import { skeyOf, spaceKey } from "../ids";

export type ForwardTarget = {
	space: string;
	channel: string;
	channelType: string;
	thread?: string;
};

export type ForwardDisplay = {
	createdAt: string;
	source?: ForwardSource;
	target?: ForwardTarget;
};

export type ForwardContext = {
	currentCommunity?: string;
	channelBySpace: (space: string) => ChannelView | undefined;
	threadNameBySpace?: (space: string) => string | undefined;
	threadChannelBySpace?: (space: string) => string | undefined;
	communities: ReadonlyMap<string, CommunityView>;
};

const spaceTypeOf = (space: string) => {
	const parts = space.split("/");

	return parts[parts.length - 2] ?? "";
};

const authorityOf = (space: string) => {
	return spaceAuthority(space) ?? "";
};

export type ChannelTargetContext = Pick<
	ForwardContext,
	"communities" | "threadChannelBySpace"
>;

export const channelTargetOf = (
	space: string,
	context: ChannelTargetContext,
	owner = authorityOf(space),
): ForwardTarget | undefined => {
	const community = context.communities.get(owner);

	if (!community) return undefined;

	const key = spaceKey(community);
	const parent = context.threadChannelBySpace?.(space);

	if (parent) {
		return {
			space: key,
			channel: skeyOf(parent),
			channelType: spaceTypeOf(parent),
			thread: skeyOf(space),
		};
	}

	if (isThreadSpace(space)) return undefined;

	return {
		space: key,
		channel: skeyOf(space),
		channelType: spaceTypeOf(space),
	};
};

export const toForwardDisplay = (
	forward: ForwardView,
	context: ForwardContext,
): ForwardDisplay => {
	const space = forward.source.space;
	const community = forward.sourceCommunity ?? authorityOf(space);
	const local = community === context.currentCommunity;

	const channel =
		forward.sourceName ??
		context.threadNameBySpace?.(space) ??
		(local ? context.channelBySpace(space)?.name : undefined);

	if (!channel) return { createdAt: forward.createdAt };

	const foreign = local ? undefined : context.communities.get(community);

	return {
		createdAt: forward.createdAt,
		source: {
			channel,
			voice: spaceTypeOf(space) === VOICE_CHANNEL || undefined,
			space: foreign?.name,
			spaceIconSrc: foreign?.picture,
		},
		target: channelTargetOf(
			space,
			{
				communities: context.communities,
				threadChannelBySpace: local ? context.threadChannelBySpace : undefined,
			},
			community,
		),
	};
};
