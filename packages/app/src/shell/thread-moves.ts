import { createEffect, onCleanup, untrack } from "solid-js";
import { channelSlug, threadRef } from "../data/ids";
import type { DataStore } from "../data/store";
import { whenOverlaysClosed } from "../screens/channel/forward/overlay-wait";
import type { ThreadLayer } from "./layers";
import type { Navigator } from "./stack";

export const followMovedThreads = (
	data: DataStore,
	stack: Pick<Navigator, "mounted" | "retargetThread">,
) => {
	let disposed = false;

	onCleanup(() => {
		disposed = true;
	});

	const follow = (layer: ThreadLayer) => {
		const community = data.spaceByKey(layer.space);

		if (!community) return;

		const space = data.space(community);
		const channels = space.channels.value();

		if (!channels) return;

		const ref = threadRef(community.did, layer.thread);
		const routed = space.channelBySlug(layer.channel);

		if (routed) {
			const listed = data.threadsOf(routed.space).value();

			if (!listed || listed.some((entry) => entry.space === ref)) return;
		}

		if (data.threads.isGone(ref)) return;

		const home = data.threads.homeOf(ref);

		if (!home || home === routed?.space) {
			untrack(() => data.threads.locate(ref));

			return;
		}

		const channel = channels.find((entry) => entry.space === home);

		if (!channel) {
			untrack(() => data.threads.forget(ref));

			return;
		}

		void whenOverlaysClosed().then(() => {
			if (disposed) return;

			stack.retargetThread(layer.thread, {
				channel: channelSlug(channel),
				channelType: channel.type,
			});
		});
	};

	createEffect(() => {
		for (const layer of stack.mounted()) {
			if (layer.kind === "thread") follow(layer);
		}
	});
};
