import { createEffect, untrack } from "solid-js";
import { channelSlug, spaceKey } from "../data/ids";
import type { DataStore } from "../data/store";
import type { Layer } from "./layers";
import type { Stack } from "./stack";
import { lastViewedChannel } from "./text-channel";

const SETTINGS_DETAIL: Layer = { kind: "editProfile" };

const spaceDetail = (
	data: DataStore,
	key: string,
): Layer | null | undefined => {
	const list = data.communities.value();

	if (!list) return data.communities.error() ? null : undefined;

	const community = list.find((entry) => spaceKey(entry) === key);

	if (!community) return null;

	const space = data.space(community);
	const channels = space.channels.value();

	if (!channels) return space.channels.error() ? null : undefined;

	const target = lastViewedChannel(data, community, channels);

	if (!target) return null;

	return {
		kind: "chat",
		space: key,
		channel: channelSlug(target),
		channelType: target.type,
	};
};

export const installSplitDetail = (data: DataStore, stack: Stack) => {
	let filled: string | undefined;

	createEffect(() => {
		if (!stack.split()) {
			filled = undefined;

			return;
		}

		const root = stack.root();
		const key = `${root.tab}|${root.space ?? ""}`;

		if (filled === key) return;

		const detail =
			root.tab === "settings"
				? SETTINGS_DETAIL
				: root.tab === "spaces" && root.space
					? spaceDetail(data, root.space)
					: null;

		if (detail === undefined) return;

		filled = key;

		if (!detail) return;

		untrack(() => {
			if (stack.depth() === 0) stack.showDetail(detail);
		});
	});
};
