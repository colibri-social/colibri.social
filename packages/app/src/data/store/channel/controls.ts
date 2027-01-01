import {
	classifyThrown,
	createLogger,
	isThreadSpace,
	refreshMessageWindow,
} from "@colibri-social/lib";
import { placementOf } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { TAIL_PER_CHANNEL } from "../../live-tail";
import { PAGE_SIZE } from "../feeds";
import type { FeedControl } from "../types";
import type { ChannelDeps } from "./deps";
import type { FeedHistory } from "./history";
import type { FeedRead } from "./read";
import type { FeedState } from "./state";
import type { FeedWindow } from "./window";

const log = createLogger("store");

const warnListFailed = (message: string) => {
	return (thrown: unknown) => {
		log.warn(message, {
			code: classifyThrown(thrown, { method: "channel.listMessages" }).code,
		});
	};
};

export const createFeedControl = (
	state: FeedState,
	deps: ChannelDeps,
	window: FeedWindow,
	read: FeedRead,
	history: FeedHistory,
): FeedControl => {
	const { ref, ready, cursor, gap } = state;
	const { core } = deps;
	const { cache, currentEpoch } = core;

	const refresh = (): Promise<void> => {
		if (!untrack(ready) || state.opening) return Promise.resolve();

		const epoch = currentEpoch();
		const keepPlace = untrack(() => core.isViewing(ref)) || core.holds.has(ref);

		return state.track((isCurrent) =>
			window.refreshFromNetwork(keepPlace).then(() => {
				if (!isCurrent()) return;

				state.setOpenError(undefined);
				window.confirm(epoch);
			}, warnListFailed("channel refresh failed")),
		);
	};

	const catchUpStored = async () => {
		if (!cache || state.opening || untrack(ready)) return;

		const stored = await cache.read(ref);

		if (!stored || state.opening || untrack(ready)) return;

		const page = await deps.newestSince(ref, stored.messages.at(-1)?.rkey);

		if (state.opening || untrack(ready)) return;

		const refreshed = refreshMessageWindow(stored.messages, page, {
			pageSize: PAGE_SIZE,
			cachedCursor: stored.cursor,
		});

		cache.offer(ref, refreshed.messages, {
			cursor: refreshed.cursor,
			hasMore: !!refreshed.cursor,
			readCursor: stored.readCursor,
		});
	};

	const evict = () => {
		if (untrack(state.pending).length > 0) return;

		const held = untrack(gap);
		const shown = held ? held.latest : untrack(state.storedMessages);
		const epoch = currentEpoch();

		if (untrack(ready) && shown.length > 0) {
			const kept = shown.slice(-TAIL_PER_CHANNEL);

			const continuous =
				!isThreadSpace(ref) &&
				epoch !== undefined &&
				state.confirmedEpoch === epoch &&
				state.provisionalFrom === undefined &&
				untrack(state.confirmed);

			deps.summaries.tails.put(ref, {
				messages: kept,
				cursor:
					kept.length < shown.length
						? kept[0]?.rkey
						: held
							? held.cursor
							: untrack(cursor),
				...(kept.length < shown.length
					? { after: shown[shown.length - kept.length - 1]?.rkey }
					: {}),
				...(continuous ? { epoch } : {}),
			});
		}

		state.confirmedEpoch = undefined;
		state.provisionalFrom = undefined;
		state.predecessor = undefined;
		state.unresolvedEntry = false;

		batch(() => {
			state.setGap(undefined);
			state.setMessageList([]);
			state.setCursor(undefined);
			state.setUnreadAfter(undefined);
			state.setReady(false);
			state.setConfirmed(false);
		});
	};

	return {
		adoptReadCursor: (next) => {
			if (state.readThrough !== undefined && state.readThrough >= next) return;

			state.readThrough = next;

			if (core.onScreen(ref)) return;

			const marker = untrack(state.unreadAfter);

			const anchor = untrack(state.messages).find(
				(message) => message.rkey === marker,
			);

			const markerPlacement = anchor ? placementOf(anchor) : marker;

			if (markerPlacement === undefined || markerPlacement >= next) return;

			state.setUnreadAfter(untrack(() => read.unreadFrom(next))?.before);
		},
		ensureOpen: () => {
			if (state.opening) return;

			if (!untrack(ready) && window.paintFromMemory() !== "continuous") {
				window.openFeed();

				return;
			}

			void history.apply();
		},
		refresh,
		refreshIfStale: () => {
			const epoch = currentEpoch();

			const fresh =
				!isThreadSpace(ref) &&
				epoch !== undefined &&
				state.confirmedEpoch === epoch &&
				untrack(state.confirmed);

			return fresh ? history.apply() : refresh();
		},
		catchUp: () =>
			untrack(ready)
				? refresh()
				: catchUpStored().catch(
						warnListFailed("cached channel catch-up failed"),
					),
		evict,
		historyChanged: () => void history.applyIfShown(),
	};
};
