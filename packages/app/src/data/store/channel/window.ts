import {
	classifyThrown,
	createLogger,
	isThreadSpace,
	refreshMessageWindow,
} from "@colibri-social/lib";
import {
	byPlacement,
	type MessageView,
	placementOf,
} from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { skeyOf } from "../../ids";
import { sentWhileAway } from "../../visibility";
import {
	insertSorted,
	isBehind,
	mergeByPlacement,
	newerCursor,
	oldestPlacement,
} from "../feed-order";
import { PAGE_SIZE } from "../feeds";
import type { FeedGap } from "../types";
import type { ChannelDeps } from "./deps";
import type { FeedRead } from "./read";
import type { FeedState } from "./state";

const STALE_OPEN_MS = 15_000;

const log = createLogger("store");

type StoredWindow = {
	messages: readonly MessageView[];
	cursor?: string;
	readCursor?: string;
};

export const createFeedWindow = (
	state: FeedState,
	deps: ChannelDeps,
	upsert: (message: MessageView) => void,
	read: FeedRead,
) => {
	const { ref, community } = state;
	const { core, summaries, unread, jumps, writes } = deps;
	const { source, cache, currentEpoch } = core;
	const { tails, summaryAnchors } = summaries;

	const covers = (list: readonly MessageView[], after?: string) => {
		const target = jumps.peek(ref);

		if (target && !list.some((message) => message.rkey === target)) {
			return false;
		}

		if (!untrack(() => unread.unread[community]?.[skeyOf(ref)]?.hasUnread)) {
			return true;
		}

		const through = unread.knownReadState(ref)?.cursor;
		const floor = after ?? (list[0] && placementOf(list[0]));

		return !!through && !!floor && through >= floor;
	};

	const paintFromTail = (
		window?: StoredWindow,
	): "continuous" | "provisional" | undefined => {
		const tail = tails.peek(ref);
		const latest = tail?.messages ?? [];
		const first = latest[0];

		if (!tail || !first) return undefined;

		const epoch = currentEpoch();

		const continuous =
			!isThreadSpace(ref) && epoch !== undefined && tail.epoch === epoch;

		const stored = window?.messages ?? [];
		const storedLast = stored.at(-1);
		const storedNewest = storedLast && placementOf(storedLast);
		const overlaps = !!storedNewest && storedNewest >= placementOf(first);
		const target = jumps.peek(ref);

		const targetInTail =
			!!target && latest.some((message) => message.rkey === target);

		const held: FeedGap | undefined =
			storedNewest && !overlaps && !continuous && !targetInTail
				? { after: storedNewest, latest, cursor: tail.cursor }
				: undefined;

		const list = overlaps
			? mergeByPlacement(stored, latest)
			: held
				? stored.slice()
				: latest.slice();

		const after = overlaps || held ? undefined : tail.after;

		if (!targetInTail && !covers(list, after)) return undefined;

		tails.take(ref);
		summaryAnchors.delete(ref);

		batch(() => {
			state.setGap(held);
			state.setMessageList(list);
			state.setCursor(overlaps || held ? window?.cursor : tail.cursor);
			state.setUnreadAfter(undefined);

			state.readThrough = newerCursor(
				unread.knownReadState(ref)?.cursor,
				window?.readCursor,
				state.readThrough,
			);

			state.setReady(true);
		});

		state.confirmedEpoch = continuous ? epoch : undefined;
		state.provisionalFrom = continuous ? undefined : placementOf(first);
		state.predecessor = after;

		if (continuous) state.setConfirmed(true);

		state.remember();

		return continuous ? "continuous" : "provisional";
	};

	const paintFromMemory = () => {
		const remembered = cache?.recall(ref);
		const outcome = paintFromTail(remembered);

		if (!outcome && remembered) state.paint(remembered);

		return outcome;
	};

	const refreshFromNetwork = async (keepPlace = false) => {
		const { messages, gap, cursor } = state;
		const held = untrack(gap);
		const patchy = state.provisionalFrom;

		const knownLast = (held ? held.latest : untrack(messages)).at(-1);

		const newestKnown =
			patchy || !knownLast ? undefined : placementOf(knownLast);

		const knownBefore = new Set(
			[...untrack(messages), ...(held?.latest ?? [])].map(
				(message) => message.rkey,
			),
		);

		const keepArrived = (
			list: readonly MessageView[],
			merged: MessageView[],
		) => {
			const kept = new Set(merged.map((message) => message.rkey));

			const arrived = list.filter(
				(message) => !knownBefore.has(message.rkey) && !kept.has(message.rkey),
			);

			for (const message of arrived) {
				if (!message.placement) writes.arrivals.arrive(ref, message.rkey);
			}

			return arrived.length > 0 ? insertSorted(merged, arrived) : merged;
		};

		const fetched = await deps.newestSince(ref, newestKnown);

		const page = {
			...fetched,
			items: state.withoutDiscarded(fetched.items) as MessageView[],
		};

		const arrived = page.items.filter(
			(message) => !knownBefore.has(message.rkey),
		);

		const wasMissed = (sentAt: number) => {
			return state.unresolvedEntry || sentWhileAway(sentAt);
		};

		const keepsWindow = keepPlace || state.unresolvedEntry;

		if (read.hasMissed(arrived, wasMissed)) {
			await unread.awaitFresh(community);
		}

		state.readThrough = newerCursor(
			unread.knownReadState(ref)?.cursor,
			state.readThrough,
		);

		state.provisionalFrom = undefined;

		const replaces =
			!!patchy && !!page.cursor && (oldestPlacement(page.items) ?? "") > patchy;

		if (replaces) state.predecessor = undefined;

		const refreshed = (
			list: readonly MessageView[],
			cachedCursor: string | undefined,
		) => {
			return replaces
				? { messages: [...page.items].sort(byPlacement), cursor: page.cursor }
				: refreshMessageWindow(list, page, {
						pageSize: PAGE_SIZE,
						cachedCursor,
					});
		};

		const current = untrack(gap);

		if (current) {
			const merged = refreshed(current.latest, current.cursor);

			batch(() => {
				state.setGap({
					after: current.after,
					latest: keepArrived(current.latest, merged.messages),
					cursor: merged.cursor,
				});

				read.markMissed(arrived, wasMissed);
			});

			state.remember();

			return;
		}

		const last = untrack(messages).at(-1);
		const newest = last && placementOf(last);

		if (keepsWindow && newest && isBehind(newest, page)) {
			batch(() => {
				state.setGap({
					after: newest,
					latest: [...page.items].sort(byPlacement),
					cursor: page.cursor,
				});

				read.markMissed(arrived, wasMissed);
			});

			state.remember();

			return;
		}

		const live = untrack(messages);
		const merged = refreshed(live, untrack(cursor));

		batch(() => {
			state.setCursor(merged.cursor);
			state.setMessages(keepArrived(live, merged.messages));
			read.markMissed(arrived, wasMissed);
		});
	};

	const open = async (): Promise<boolean> => {
		const { ready, messages } = state;

		if (!untrack(ready) && cache) {
			const stored = await cache.read(ref);

			if (stored && !untrack(ready)) {
				const outcome = paintFromTail(stored);

				if (outcome === "continuous") return true;
				if (!outcome) state.paint(stored);
			}
		}

		if (untrack(ready) && untrack(messages).length > 0) {
			await refreshFromNetwork();

			return false;
		}

		const target = jumps.peek(ref);
		const position = unread.readStateOf(ref);

		const aroundPageOf = (rkey: string | undefined) => {
			return rkey
				? source.listMessages({
						channel: ref,
						limit: PAGE_SIZE,
						around: rkey,
					})
				: undefined;
		};

		const [latestPage, aroundPage, status] = await Promise.all([
			source.listMessages({ channel: ref, limit: PAGE_SIZE }),
			target
				? aroundPageOf(target)
				: position.then((read) =>
						aroundPageOf(read?.hasUnread ? read.cursor : undefined),
					),
			position,
		]);

		const readCursor = status?.hasUnread ? status.cursor : undefined;
		const latest = latestPage.items.slice().sort(byPlacement);
		const around = aroundPage?.items.slice().sort(byPlacement) ?? [];
		const aroundLast = around.at(-1);
		const aroundNewest = aroundLast && placementOf(aroundLast);
		const joinAt = latest[0] && placementOf(latest[0]);

		const detached =
			!!aroundPage?.forwardCursor &&
			!!aroundNewest &&
			!!joinAt &&
			aroundNewest < joinAt;

		const collected = detached ? around : mergeByPlacement(around, latest);

		const oldest = collected[0] && placementOf(collected[0]);

		const next =
			aroundPage && (detached || (oldest && joinAt && oldest < joinAt))
				? aroundPage.cursor
				: latestPage.cursor;

		const firstUnread = readCursor
			? collected.find((message) => placementOf(message) > readCursor)
			: undefined;

		const newestLatest = latest.at(-1);

		state.readThrough =
			status?.cursor ?? (newestLatest && placementOf(newestLatest));

		const late = tails.take(ref);

		summaryAnchors.delete(ref);
		state.predecessor = undefined;

		batch(() => {
			state.setGap(
				detached && aroundNewest
					? { after: aroundNewest, latest, cursor: latestPage.cursor }
					: undefined,
			);

			state.setMessages(collected);
			state.setCursor(next);

			state.setUnreadAfter(
				firstUnread
					? collected[collected.indexOf(firstUnread) - 1]?.rkey
					: undefined,
			);

			state.setReady(true);

			for (const message of late?.messages ?? []) upsert(message);
		});

		state.remember();

		return false;
	};

	const confirm = (epoch: string | undefined) => {
		state.confirmedEpoch = epoch;
		state.setConfirmed(true);

		const opensAtMarker =
			state.unresolvedEntry && !core.scrollPositions.has(ref);

		state.unresolvedEntry = false;

		if (opensAtMarker && core.onScreen(ref)) read.markRead();
	};

	const openFeed = (keepError = false): Promise<void> => {
		if (state.attempt) return state.attempt.promise;
		if (!keepError) state.setOpenError(undefined);

		const epoch = currentEpoch();

		return state.track((isCurrent) =>
			open().then(
				(continuous) => {
					if (!isCurrent()) return;

					state.setOpenError(undefined);

					if (!continuous) confirm(epoch);
				},
				(thrown: unknown) => {
					const failure = classifyThrown(thrown, {
						method: "channel.listMessages",
					});

					log.warn("channel open failed", { code: failure.code });

					if (isCurrent()) state.setOpenError(failure);
				},
			),
		);
	};

	const reload = (): Promise<void> => {
		const running = state.attempt;

		if (running && Date.now() - running.started < STALE_OPEN_MS) {
			return running.promise;
		}

		if (running) {
			state.attempt = undefined;
			state.opening = false;
		}

		if (untrack(state.ready) && !untrack(state.openError)) {
			return Promise.resolve();
		}

		return openFeed(true);
	};

	return {
		paintFromMemory,
		refreshFromNetwork,
		confirm,
		openFeed,
		reload,
	};
};

export type FeedWindow = ReturnType<typeof createFeedWindow>;
