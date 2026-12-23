import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { SpaceRef } from "@colibri-social/sdk";
import type { VirtualAnchor } from "@colibri-social/ui";
import { type Accessor, createEffect, createSignal, untrack } from "solid-js";
import type { ChannelData } from "../../data/store";

const log = createLogger("conversation");

type PositionedMessage = { key: string; rkey?: string };

export type SavedPositionOptions = {
	positions: Map<SpaceRef, VirtualAnchor>;
	feed: Accessor<ChannelData | undefined>;
	revealed: Accessor<boolean>;
	isActive: Accessor<boolean>;
	jumpPending: (channel: SpaceRef) => boolean;
	items: () => readonly PositionedMessage[];
	keyFor: (rkey: string) => string;
	setJumping: (update: (count: number) => number) => void;
};

export const createSavedPosition = (options: SavedPositionOptions) => {
	const { positions } = options;
	const [located, setLocated] = createSignal<ChannelData>();
	const [opened, setOpened] = createSignal(false);

	let loading: ChannelData | undefined;
	let indexedItems: readonly PositionedMessage[] | undefined;
	let rkeys = new Map<string, string>();

	const rkeyOf = (key: string) => {
		const items = untrack(options.items);

		if (items !== indexedItems) {
			indexedItems = items;
			rkeys = new Map();

			for (const item of items) {
				if (item.rkey) rkeys.set(item.key, item.rkey);
			}
		}

		return rkeys.get(key);
	};

	const appliesTo = (channel: SpaceRef) => {
		return (
			positions.has(channel) && !untrack(() => options.jumpPending(channel))
		);
	};

	const loaded = (current: ChannelData) => {
		const saved = positions.get(current.channel);
		const messages = untrack(current.messages);

		return !!saved?.candidates.some((candidate) =>
			messages.some((message) => message.rkey === candidate.key),
		);
	};

	const inPlace = (current: ChannelData) => {
		return !appliesTo(current.channel) || loaded(current);
	};

	const load = async (current: ChannelData) => {
		const saved = positions.get(current.channel);

		options.setJumping((count) => count + 1);

		try {
			for (const candidate of saved?.candidates ?? []) {
				await current.loadAround(candidate.key);

				if (loaded(current)) return;
			}
		} catch (thrown) {
			log.warn("restoring the scroll position failed", {
				code: classifyThrown(thrown, { method: "channel.listMessages" }).code,
			});
		} finally {
			options.setJumping((count) => count - 1);
		}

		positions.delete(current.channel);
		current.jumpToLatest();
	};

	const restoring = () => {
		const current = options.feed();

		return !opened() && !!current && appliesTo(current.channel);
	};

	createEffect(() => {
		const current = options.feed();

		if (!current?.ready() || options.revealed()) return;
		if (!options.isActive()) return;
		if (untrack(located) === current || loading === current) return;

		if (inPlace(current)) {
			setLocated(current);

			return;
		}

		loading = current;

		void load(current).then(() => {
			loading = undefined;
			setLocated(current);
		});
	});

	const anchor = (): VirtualAnchor | undefined => {
		const current = untrack(options.feed);
		const saved = current && positions.get(current.channel);

		if (!saved) return undefined;

		return {
			candidates: saved.candidates.map((candidate) => ({
				key: options.keyFor(candidate.key),
				top: candidate.top,
			})),
		};
	};

	const save = (next: VirtualAnchor | undefined) => {
		const channel = untrack(options.feed)?.channel;

		setOpened(true);

		if (!channel) return;

		const candidates = (next?.candidates ?? []).flatMap((candidate) => {
			const rkey = rkeyOf(candidate.key);

			return rkey ? [{ key: rkey, top: candidate.top }] : [];
		});

		if (candidates.length > 0) positions.set(channel, { candidates });
		else positions.delete(channel);
	};

	return {
		appliesTo,
		inPlace,
		ready: (current: ChannelData) => located() === current,
		restoring,
		anchor,
		save,
	};
};
