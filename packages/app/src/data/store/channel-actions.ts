import type { CategoryView, ChannelView, Did } from "@colibri-social/sdk";
import { skeyOf } from "../ids";
import type {
	CategoryOverrides,
	CreateChannelInput,
	UpdateChannelInput,
} from "../source";
import type { ChannelLists } from "./channel-lists";
import type { StoreCore } from "./core";
import { inOrder } from "./feed-order";
import { communityOfRef } from "./helpers";

export const createChannelActions = (core: StoreCore, lists: ChannelLists) => {
	const { source, channelLoads, categoryLoads, pendingChannels } = core;
	const { withChannel, patchChannel, withCategory } = lists;

	const reorderLooseChannels = async (community: Did, channels: string[]) => {
		const load = channelLoads.get(community);

		const previous = (load?.value() ?? [])
			.filter((entry) => !entry.category)
			.map((entry) => skeyOf(entry.space));

		const sortLoose = (order: readonly string[]) => {
			const keys = new Set(order);

			load?.update((list) => {
				const sorted = inOrder(
					list.filter((entry) => keys.has(skeyOf(entry.space))),
					order,
					(entry) => skeyOf(entry.space),
				);

				let next = 0;

				return list.map((entry) =>
					keys.has(skeyOf(entry.space)) ? (sorted[next++] ?? entry) : entry,
				);
			});
		};

		sortLoose(channels);

		try {
			await source.reorderChannels({ community, channels });
		} catch (error) {
			sortLoose(previous);

			throw error;
		}
	};

	const channelActions = {
		duplicate: async (view: ChannelView) => {
			const community = communityOfRef(view.space);
			const base = view.name.slice(0, 27);

			const created = await source.createChannel({
				community,
				type: view.type,
				name: `${base}-copy`,
				category: view.category,
				description: view.description,
				...(view.permissionOverrides?.length
					? { permissionOverrides: view.permissionOverrides }
					: {}),
			});

			pendingChannels.remember(community, created.space, created);
			withChannel(community, created, true);

			return created;
		},
		remove: async (view: ChannelView) => {
			const community = communityOfRef(view.space);

			pendingChannels.remember(community, view.space, undefined);
			withChannel(community, view, false);

			try {
				await source.deleteChannel({ channel: view.space });
			} catch (error) {
				pendingChannels.forget(community, view.space);
				withChannel(community, view, true);

				throw error;
			}
		},
		create: async (input: CreateChannelInput) => {
			const view = await source.createChannel(input);

			pendingChannels.remember(input.community, view.space, view);
			withChannel(input.community, view, true);

			return view;
		},
		update: async (input: UpdateChannelInput) => {
			const view = await source.updateChannel(input);
			const community = communityOfRef(view.space);

			pendingChannels.remember(community, view.space, view);
			patchChannel(community, view);

			return view;
		},
		reorder: async (
			community: Did,
			category: string | undefined,
			channels: string[],
		) => {
			if (category === undefined) {
				await reorderLooseChannels(community, channels);

				return;
			}

			const load = categoryLoads.get(community);

			const previous = (load?.value() ?? [])
				.find((entry) => entry.rkey === category)
				?.channels.map((entry) => skeyOf(entry.space));

			const sortChannels = (order: readonly string[]) => {
				return load?.update((list) =>
					list.map((entry) =>
						entry.rkey === category
							? {
									...entry,
									channels: inOrder(entry.channels, order, (channel) =>
										skeyOf(channel.space),
									),
								}
							: entry,
					),
				);
			};

			sortChannels(channels);

			try {
				await source.reorderChannels({ community, category, channels });
			} catch (error) {
				if (previous) sortChannels(previous);

				throw error;
			}
		},
	};

	const categoryActions = {
		create: async (
			community: Did,
			name: string,
			permissions: CategoryOverrides = {},
		) => {
			const view = await source.createCategory({
				community,
				name,
				...permissions,
			});

			withCategory(community, view, "create");

			return view;
		},
		update: async (
			community: Did,
			category: string,
			changes: { name?: string } & CategoryOverrides,
		) => {
			const view = await source.updateCategory({
				community,
				category,
				...changes,
			});

			withCategory(community, view, "update");

			return view;
		},
		rename: async (community: Did, category: string, name: string) => {
			const view = await source.updateCategory({ community, category, name });

			withCategory(community, view, "update");

			return view;
		},
		remove: async (community: Did, category: CategoryView) => {
			await source.deleteCategory({ community, category: category.rkey });
			withCategory(community, category, "delete");
		},
		reorder: async (community: Did, categories: string[]) => {
			const load = categoryLoads.get(community);
			const previous = (load?.value() ?? []).map((entry) => entry.rkey);

			const sortCategories = (order: readonly string[]) => {
				return load?.update((list) =>
					inOrder(list, order, (entry) => entry.rkey),
				);
			};

			sortCategories(categories);

			try {
				await source.reorderCategories({ community, categories });
			} catch (error) {
				sortCategories(previous);

				throw error;
			}
		},
	};

	return { channelActions, categoryActions };
};
