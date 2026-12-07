import type { CategoryView, ChannelView, Did } from "@colibri-social/sdk";
import { channelIdentity } from "./channel-layout";

type PendingChannel = {
	view: ChannelView | undefined;
	until: number;
	seenInChannels: boolean;
	seenInCategories: boolean;
};

const PENDING_CHANNEL_TTL_MS = 60_000;

const reflects = (served: ChannelView | undefined, pending: PendingChannel) => {
	const view = pending.view;

	if (!view) return !served;

	return (
		!!served &&
		served.name === view.name &&
		served.category === view.category &&
		served.description === view.description
	);
};

export const createPendingChannels = (clock: () => number = Date.now) => {
	const spaces = new Map<Did, Map<string, PendingChannel>>();

	const live = (community: Did) => {
		const entries = spaces.get(community);

		if (!entries) return undefined;

		const now = clock();

		for (const [id, entry] of entries) {
			if (entry.until <= now) entries.delete(id);
		}

		if (entries.size > 0) return entries;

		spaces.delete(community);

		return undefined;
	};

	const settle = (community: Did, id: string, entry: PendingChannel) => {
		if (!entry.seenInChannels || !entry.seenInCategories) return;

		spaces.get(community)?.delete(id);
	};

	const remember = (
		community: Did,
		space: string,
		view: ChannelView | undefined,
	) => {
		const entries = spaces.get(community) ?? new Map();

		entries.set(channelIdentity(space), {
			view,
			until: clock() + PENDING_CHANNEL_TTL_MS,
			seenInChannels: false,
			seenInCategories: false,
		});

		spaces.set(community, entries);
	};

	const forget = (community: Did, space: string) => {
		spaces.get(community)?.delete(channelIdentity(space));
	};

	const overChannels = (community: Did, list: ChannelView[]) => {
		const entries = live(community);

		if (!entries) return list;

		let next = list;

		for (const [id, entry] of [...entries]) {
			const served = list.find((channel) => {
				return channelIdentity(channel.space) === id;
			});

			if (reflects(served, entry)) {
				entry.seenInChannels = true;
				settle(community, id, entry);

				continue;
			}

			const rest = next.filter((channel) => {
				return channelIdentity(channel.space) !== id;
			});

			next = entry.view ? [...rest, entry.view] : rest;
		}

		return next;
	};

	const overCategories = (community: Did, list: CategoryView[]) => {
		const entries = live(community);

		if (!entries) return list;

		let next = list;

		for (const [id, entry] of [...entries]) {
			const holder = list.find((category) => {
				return category.channels.some((channel) => {
					return channelIdentity(channel.space) === id;
				});
			});

			const served = holder?.channels.find((channel) => {
				return channelIdentity(channel.space) === id;
			});

			const placed = entry.view?.category;
			const expected = entry.view && placed ? entry.view : undefined;

			const matches =
				holder?.rkey === placed &&
				reflects(served, { ...entry, view: expected });

			if (matches) {
				entry.seenInCategories = true;
				settle(community, id, entry);

				continue;
			}

			next = next.map((category) => {
				const rest = category.channels.filter((channel) => {
					return channelIdentity(channel.space) !== id;
				});

				const channels =
					expected && category.rkey === placed ? [...rest, expected] : rest;

				return { ...category, channels };
			});
		}

		return next;
	};

	return { remember, forget, overChannels, overCategories };
};
