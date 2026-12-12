import { createLru, MEMORY_WINDOW_COUNT } from "@colibri-social/lib";
import type { MessageView, SpaceRef } from "@colibri-social/sdk";
import type { StoreCore } from "./core";
import { oldestPlacement } from "./feed-order";

export const PAGE_SIZE = 60;

const CATCH_UP_PAGES = 4;

export const createFeeds = (core: StoreCore) => {
	const { source, holds, viewing, feedControls } = core;
	const recentFeeds = createLru<true>(MEMORY_WINDOW_COUNT);

	const touchFeed = (ref: SpaceRef) => {
		for (const key of recentFeeds.remember(ref, true)) {
			const evicted = key as SpaceRef;

			if (holds.has(evicted) || viewing() === evicted) {
				recentFeeds.remember(evicted, true);

				continue;
			}

			feedControls.get(evicted)?.evict();
		}
	};

	const newestSince = async (ref: SpaceRef, newestKnown?: string) => {
		const items: MessageView[] = [];
		let next: string | undefined;
		let pages = 0;

		do {
			const page = await source.listMessages({
				channel: ref,
				limit: PAGE_SIZE,
				cursor: next,
			});

			items.push(...page.items);
			next = page.cursor;
			pages += 1;

			const oldest = oldestPlacement(page.items);

			if (!newestKnown || !oldest || oldest <= newestKnown) break;
		} while (next && pages < CATCH_UP_PAGES);

		return next ? { items, cursor: next } : { items };
	};

	return { touchFeed, newestSince };
};
