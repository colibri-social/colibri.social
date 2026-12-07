import type {
	CategoryView,
	ChannelView,
	Did,
	SpaceRef,
} from "@colibri-social/sdk";
import { sameChannel } from "../channel-layout";
import { skeyOf } from "../ids";
import type { StoreCore } from "./core";
import { readKey } from "./helpers";
import type { Summaries } from "./summaries";
import type { UnreadStore } from "./unread";

export const createChannelLists = (
	core: StoreCore,
	deps: { summaries: Summaries; unread: UnreadStore },
) => {
	const { source, cache, channelLoads, categoryLoads, pendingChannels } = core;

	const dropChannel = (community: Did, space: SpaceRef) => {
		cache?.forget(space);
		deps.summaries.forgetLive((ref) => sameChannel(ref, space));
		deps.unread.readStates.delete(readKey(community, skeyOf(space)));

		channelLoads
			.get(community)
			?.update((list) =>
				list.filter((entry) => !sameChannel(entry.space, space)),
			);

		categoryLoads.get(community)?.update((list) =>
			list.map((category) =>
				category.channels.some((entry) => sameChannel(entry.space, space))
					? {
							...category,
							channels: category.channels.filter(
								(entry) => !sameChannel(entry.space, space),
							),
						}
					: category,
			),
		);
	};

	const withChannel = (community: Did, view: ChannelView, add: boolean) => {
		channelLoads.get(community)?.update((list) => {
			const rest = list.filter(
				(entry) => !sameChannel(entry.space, view.space),
			);

			return add ? [...rest, view] : rest;
		});

		categoryLoads.get(community)?.update((list) =>
			list.map((category) => {
				const rest = category.channels.filter(
					(entry) => !sameChannel(entry.space, view.space),
				);

				const channels =
					add && view.category === category.rkey ? [...rest, view] : rest;

				return channels.length === category.channels.length &&
					channels.every((entry, index) => entry === category.channels[index])
					? category
					: { ...category, channels };
			}),
		);
	};

	const patchChannel = (community: Did, view: ChannelView) => {
		channelLoads
			.get(community)
			?.update((list) =>
				list.some((entry) => sameChannel(entry.space, view.space))
					? list.map((entry) =>
							sameChannel(entry.space, view.space) ? view : entry,
						)
					: [...list, view],
			);

		categoryLoads.get(community)?.update((list) =>
			list.map((category) => {
				const index = category.channels.findIndex((entry) =>
					sameChannel(entry.space, view.space),
				);

				const belongs = view.category === category.rkey;

				if (index === -1) {
					return belongs
						? { ...category, channels: [...category.channels, view] }
						: category;
				}

				const channels = belongs
					? category.channels.map((entry, at) => (at === index ? view : entry))
					: category.channels.filter((_, at) => at !== index);

				return { ...category, channels };
			}),
		);
	};

	const withCategory = (
		community: Did,
		view: CategoryView,
		event: "create" | "update" | "delete",
	) => {
		return categoryLoads.get(community)?.update((list) => {
			if (event === "delete") {
				return list.filter((entry) => entry.rkey !== view.rkey);
			}

			if (!list.some((entry) => entry.rkey === view.rkey)) {
				return [...list, { ...view, channels: [...view.channels] }];
			}

			return list.map((entry) =>
				entry.rkey === view.rkey
					? { ...entry, ...view, channels: [...view.channels] }
					: entry,
			);
		});
	};

	source.subscribe((event) => {
		if (event.$type === "categoryRemovedEvent") {
			categoryLoads
				.get(event.community)
				?.update((list) => list.filter((entry) => entry.rkey !== event.rkey));

			return;
		}

		if (event.$type === "channelRemovedEvent") {
			pendingChannels.forget(event.community, event.channel);
			dropChannel(event.community, event.channel);

			return;
		}

		if (event.$type === "categoryEvent") {
			withCategory(event.community, event.category, event.event);

			return;
		}

		if (event.$type !== "channelEvent") return;

		if (event.event === "update") {
			patchChannel(event.community, event.channel);

			return;
		}

		if (event.event !== "create") {
			pendingChannels.forget(event.community, event.channel.space);
		}

		withChannel(event.community, event.channel, event.event === "create");
	});

	return { withChannel, patchChannel, withCategory };
};

export type ChannelLists = ReturnType<typeof createChannelLists>;
