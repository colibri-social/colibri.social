import { classifyThrown, createLogger } from "@colibri-social/lib";
import { byPlacement, placementOf } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { mergeByPlacement } from "../feed-order";
import { PAGE_SIZE } from "../feeds";
import type { ChannelDeps } from "./deps";
import type { FeedState } from "./state";

const log = createLogger("store");

export const createFeedPaging = (state: FeedState, deps: ChannelDeps) => {
	const { ref, storedMessages, cursor, gap, setGap, setCursor, setMessages } =
		state;

	const { source } = deps.core;

	const loadOlder = () => {
		const before = cursor();

		if (!before || state.loadingOlder()) return;

		state.setLoadingOlder(true);

		void source
			.listMessages({ channel: ref, limit: PAGE_SIZE, cursor: before })
			.then(
				(page) =>
					batch(() => {
						if (untrack(cursor) === before) {
							setMessages((list) => mergeByPlacement(page.items, list));
							setCursor(page.cursor);
						}

						state.setLoadingOlder(false);
					}),
				(thrown: unknown) => {
					log.warn("older messages failed", {
						code: classifyThrown(thrown, {
							method: "channel.listMessages",
						}).code,
					});

					state.setLoadingOlder(false);
				},
			);
	};

	const loadNewer = () => {
		const held = gap();

		if (!held || state.loadingNewer()) return;

		state.setLoadingNewer(true);

		void source
			.listMessages({
				channel: ref,
				limit: PAGE_SIZE,
				cursor: held.after,
				reverse: true,
			})
			.then(
				(page) => {
					const current = untrack(gap);

					if (current?.after !== held.after) {
						state.setLoadingNewer(false);

						return;
					}

					const items = page.items
						.filter((message) => placementOf(message) > current.after)
						.sort(byPlacement);

					const first = current.latest[0];
					const last = items.at(-1);
					const joinAt = first && placementOf(first);
					const newest = last && placementOf(last);

					const joined =
						!page.cursor || !newest || (!!joinAt && newest >= joinAt);

					batch(() => {
						if (joined) {
							setGap(undefined);

							setMessages((list) =>
								mergeByPlacement(items, list, current.latest),
							);
						} else {
							setGap({ ...current, after: newest });
							setMessages((list) => mergeByPlacement(items, list));
						}

						state.setLoadingNewer(false);
					});
				},
				(thrown: unknown) => {
					log.warn("loading newer messages failed", {
						code: classifyThrown(thrown, {
							method: "channel.listMessages",
						}).code,
					});

					state.setLoadingNewer(false);
				},
			);
	};

	const loadAround = async (rkey: string) => {
		if (untrack(storedMessages).some((message) => message.rkey === rkey)) {
			return true;
		}

		const page = await source.listMessages({
			channel: ref,
			limit: PAGE_SIZE,
			around: rkey,
		});

		const items = page.items.slice().sort(byPlacement);
		const oldest = items[0]?.rkey;
		const newest = items.at(-1)?.rkey;

		if (!oldest || !newest) return false;

		const held = untrack(gap);
		const latest = held ? held.latest : untrack(storedMessages);
		const latestCursor = held ? held.cursor : untrack(cursor);
		const joinAt = latest[0]?.rkey;
		const joined = !page.forwardCursor || (!!joinAt && newest >= joinAt);

		batch(() => {
			if (joined) {
				setGap(undefined);

				setMessages(mergeByPlacement(items, latest));

				setCursor(!joinAt || oldest < joinAt ? page.cursor : latestCursor);
			} else {
				setGap({ after: newest, latest, cursor: latestCursor });
				setMessages(items);
				setCursor(page.cursor);
			}
		});

		return items.some((message) => message.rkey === rkey);
	};

	const jumpToLatest = () => {
		const held = untrack(gap);

		if (!held) return;

		batch(() => {
			setGap(undefined);
			setCursor(held.cursor);
			setMessages(held.latest);
		});
	};

	return { loadOlder, loadNewer, loadAround, jumpToLatest };
};
