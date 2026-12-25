import { classifyThrown, createLogger } from "@colibri-social/lib";
import { type MessageView, placementOf } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { mergeByPlacement, oldestPlacement } from "../feed-order";
import { PAGE_SIZE } from "../feeds";
import type { FeedGap, HistoryRange } from "../types";
import type { ChannelDeps } from "./deps";
import type { FeedState } from "./state";

const REFETCH_PAGES = 3;
const MAX_ATTEMPTS = 3;

const log = createLogger("store");

type Refetched = {
	items: MessageView[];
	reached?: string;
	next?: string;
	complete: boolean;
};

type Span = {
	from: string;
	before?: string;
	pages: number;
};

const splitAt = (list: readonly MessageView[], placement: string) => {
	return {
		below: list.filter((message) => placementOf(message) < placement),
		above: list.filter((message) => placementOf(message) >= placement),
	};
};

const cursorAbove = (list: readonly MessageView[], placement: string) => {
	const next = list.find((message) => placementOf(message) > placement);

	return next && placementOf(next);
};

export const createFeedHistory = (state: FeedState, deps: ChannelDeps) => {
	const { ref, storedMessages, cursor, gap } = state;
	const { core } = deps;
	const { source, historyRanges } = core;
	let running = false;

	const fetchSpan = async (span: Span): Promise<Refetched> => {
		const items: MessageView[] = [];
		let next = span.before;
		let reached: string | undefined;

		for (let page = 0; page < span.pages; page += 1) {
			const fetched = await source.listMessages({
				channel: ref,
				limit: PAGE_SIZE,
				cursor: next,
			});

			items.push(...fetched.items);
			next = fetched.cursor;
			reached = oldestPlacement(items);

			if (!next || !reached || reached <= span.from) {
				return { items, reached, next, complete: true };
			}
		}

		return { items, reached, next, complete: false };
	};

	const holds = (first: MessageView | undefined, held?: FeedGap) => {
		if (untrack(gap)?.after !== held?.after) return false;
		if (!first) return true;

		return untrack(storedMessages).some(
			(message) => message.rkey === first.rkey,
		);
	};

	const readingBelow = (placement: string) => {
		const anchor = core.scrollPositions.get(ref)?.candidates[0]?.key;

		return untrack(storedMessages).some(
			(message) => message.rkey === anchor && placementOf(message) < placement,
		);
	};

	const refetchLatest = async (range: HistoryRange, held: FeedGap) => {
		const first = held.latest[0];

		if (!first || range.newest < placementOf(first)) return true;

		const from = placementOf(first);

		const fetched = await fetchSpan({
			from: range.oldest > from ? range.oldest : from,
			before: cursorAbove(held.latest, range.newest),
			pages: REFETCH_PAGES,
		});

		const current = untrack(gap);

		if (!current || !holds(undefined, held)) return false;

		const items = fetched.items.filter(
			(message) => placementOf(message) >= from,
		);

		const merged = mergeByPlacement(current.latest, items);

		const cut =
			fetched.complete || !fetched.reached ? undefined : fetched.reached;

		state.setGap({
			...current,
			latest: state.withoutDiscarded(cut ? splitAt(merged, cut).above : merged),
			...(cut ? { cursor: fetched.next } : {}),
		});

		state.remember();

		return true;
	};

	const refetchLoaded = async (range: HistoryRange, held?: FeedGap) => {
		const list = untrack(storedMessages);
		const first = list[0];
		const last = list.at(-1);
		const from = first && placementOf(first);
		const upper = held && last ? placementOf(last) : undefined;
		const whole = !held && !untrack(cursor);
		const short = whole && list.length < PAGE_SIZE;

		if (!short && from && whole && range.oldest < from) {
			state.setCursor(from);
			state.remember();
		}

		if (!short && from && range.newest < from) return true;
		if (upper && range.oldest > upper) return true;

		const fetched = await fetchSpan({
			from: !short && from && from > range.oldest ? from : range.oldest,
			before: cursorAbove(list, range.newest) ?? upper,
			pages: short ? 1 : REFETCH_PAGES,
		});

		if (!holds(first, held)) return false;

		const { reached } = fetched;

		const items =
			short || !from
				? fetched.items
				: fetched.items.filter((message) => placementOf(message) >= from);

		const merged = mergeByPlacement(untrack(storedMessages), items);

		batch(() => {
			if (fetched.complete || !reached) {
				if (short && (!from || (reached && reached < from))) {
					state.setCursor(fetched.next);
				}

				state.setMessages(merged);

				return;
			}

			const { below, above } = splitAt(merged, reached);
			const lastBelow = below.at(-1);

			if (lastBelow && (held || readingBelow(reached))) {
				const latest = held
					? (untrack(gap) ?? held)
					: { latest: state.withoutDiscarded(above), cursor: fetched.next };

				state.setGap({ ...latest, after: placementOf(lastBelow) });
				state.setMessages(below);

				return;
			}

			state.predecessor = undefined;
			state.setCursor(fetched.next);
			state.setMessages(above);
		});

		return true;
	};

	const refetch = async (range: HistoryRange) => {
		const held = untrack(gap);

		if (held && !(await refetchLatest(range, held))) return false;

		return refetchLoaded(range, held);
	};

	const run = async () => {
		let attempts = 0;

		while (attempts < MAX_ATTEMPTS) {
			const range = historyRanges.get(ref);

			if (!range || state.opening || !untrack(state.ready)) return;

			if (!(await refetch(range))) {
				attempts += 1;

				continue;
			}

			if (historyRanges.get(ref) === range) historyRanges.delete(ref);
		}
	};

	const apply = async (): Promise<void> => {
		if (running || !historyRanges.has(ref)) return;

		running = true;

		try {
			await run();
		} catch (thrown) {
			log.warn("changed history refetch failed", {
				code: classifyThrown(thrown, { method: "channel.listMessages" }).code,
			});
		} finally {
			running = false;
		}
	};

	const applyIfShown = () => {
		const shown = untrack(() => core.isViewing(ref)) || core.holds.has(ref);

		return shown ? apply() : Promise.resolve();
	};

	return { apply, applyIfShown };
};

export type FeedHistory = ReturnType<typeof createFeedHistory>;
