import type { SpaceRef } from "@colibri-social/sdk";
import {
	type Accessor,
	createEffect,
	createSignal,
	onCleanup,
	untrack,
} from "solid-js";
import type { ChannelData } from "../../data/store";

type FreshReadSource = {
	readFresh: (ref: SpaceRef) => boolean;
	awaitReadFresh: (ref: SpaceRef) => Promise<void>;
};

export const createFreshReadGate = (options: {
	feed: Accessor<ChannelData | undefined>;
	isActive: Accessor<boolean>;
	data: FreshReadSource;
}) => {
	const [freshFeed, setFreshFeed] = createSignal<ChannelData>();

	createEffect(() => {
		const current = options.feed();

		if (!current || !options.isActive()) return;

		onCleanup(() => setFreshFeed(undefined));

		if (untrack(() => options.data.readFresh(current.channel))) {
			setFreshFeed(current);

			return;
		}

		let waiting = true;

		onCleanup(() => {
			waiting = false;
		});

		void options.data.awaitReadFresh(current.channel).then(() => {
			if (waiting) setFreshFeed(current);
		});
	});

	return (current: ChannelData | undefined) => {
		return current !== undefined && freshFeed() === current;
	};
};
