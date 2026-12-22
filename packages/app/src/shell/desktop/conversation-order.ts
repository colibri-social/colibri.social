import { type ChannelView, TEXT_CHANNEL } from "@colibri-social/sdk";
import { channelSlug, skeyOf, spaceKey } from "../../data/ids";
import type { DataStore, SpaceData } from "../../data/store";
import {
	type SidebarThreadState,
	sidebarThreadsFor,
} from "../../screens/spaces/sidebar-threads";
import type { ChatLayer, ThreadLayer } from "../layers";
import { displayOrder } from "../text-channel";
import type { DesktopRoute } from "./desktop-route";

export type ConversationTarget = ChatLayer | ThreadLayer;

type Row = {
	space: SpaceData;
	channel: ChannelView;
	state?: SidebarThreadState;
};

export const mainConversation = (route: DesktopRoute) => {
	return route.pane?.kind === "thread" && route.pane.presentation === "full"
		? route.pane
		: route.chat;
};

export const readableText = (channel: ChannelView) => {
	return channel.type === TEXT_CHANNEL && channel.viewer.canRead !== false;
};

export const conversationOrder = (
	data: DataStore,
	space: SpaceData,
	pane: DesktopRoute["pane"],
) => {
	const rows: Row[] = [];

	const channels = displayOrder(
		space.channels.value() ?? [],
		space.categories.value(),
	);

	const pinned =
		pane?.kind === "thread" && pane.space === spaceKey(space.community)
			? pane
			: undefined;

	for (const channel of channels) {
		rows.push({ space, channel });

		// Scanning other Spaces must not start thread requests.
		if (!readableText(channel) || !data.cachedThreads(channel.space)?.length) {
			continue;
		}

		const active =
			pinned?.channel === channelSlug(channel) ? pinned.thread : undefined;

		for (const state of sidebarThreadsFor(data, space, channel.space, active)) {
			rows.push({ space, channel, state });
		}
	}

	return rows;
};

export const conversationIndex = (
	rows: Row[],
	target: ConversationTarget | undefined,
) => {
	if (!target) return -1;

	const thread = target.kind === "thread" ? target.thread : undefined;

	return rows.findIndex(
		({ space, channel, state }) =>
			spaceKey(space.community) === target.space &&
			channelSlug(channel) === target.channel &&
			(state ? skeyOf(state.thread.space) : undefined) === thread,
	);
};
