import type { Did } from "@colibri-social/sdk";
import { createEffect, createRoot, onCleanup, untrack } from "solid-js";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";

const CACHED_REFRESH_DELAY_MS = 2_000;

export const createBackgroundGate = (core: StoreCore) => {
	const { viewing, channels } = core;
	let firstFeedShown: Promise<void> | undefined;
	let releaseFirstFeed: (() => void) | undefined;

	onCleanup(() => releaseFirstFeed?.());

	const afterFirstFeed = () => {
		if (firstFeedShown) return firstFeedShown;

		firstFeedShown = new Promise<void>((resolve) => {
			const timer = setTimeout(
				() => releaseFirstFeed?.(),
				CACHED_REFRESH_DELAY_MS,
			);

			createRoot((dispose) => {
				releaseFirstFeed = () => {
					releaseFirstFeed = undefined;
					clearTimeout(timer);
					dispose();
					resolve();
				};

				createEffect(() => {
					const ref = viewing();
					const feed = ref ? channels.get(ref) : undefined;

					if (feed?.ready()) releaseFirstFeed?.();
				});
			});
		});

		return firstFeedShown;
	};

	const foregroundWaits = new Map<Did, () => void>();

	createEffect(() => {
		const ref = viewing();

		if (!ref) return;

		const community = communityOfRef(ref);
		const wake = foregroundWaits.get(community);

		foregroundWaits.delete(community);
		wake?.();
	});

	return {
		viewingCommunity: () => {
			const ref = untrack(viewing);

			return ref ? communityOfRef(ref) : undefined;
		},
		backgroundGate: (community: Did) => {
			const foreground = new Promise<void>((resolve) => {
				foregroundWaits.set(community, resolve);
			});

			return Promise.race([foreground, afterFirstFeed()]);
		},
	};
};

export type BackgroundGate = ReturnType<typeof createBackgroundGate>;
