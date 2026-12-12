import { classifyThrown, createLogger } from "@colibri-social/lib";
import { placementOf } from "@colibri-social/sdk";
import { untrack } from "solid-js";
import { skeyOf } from "../../ids";
import { newerCursor } from "../feed-order";
import type { ChannelDeps } from "./deps";
import type { FeedState } from "./state";

const log = createLogger("store");

export const createFeedRead = (state: FeedState, deps: ChannelDeps) => {
	const { ref, community, messages, ready } = state;
	const { core, unread, notifications, threads } = deps;

	const unreadFrom = (through: string) => {
		const list = messages();

		const first = list.findIndex(
			(message) =>
				placementOf(message) > through &&
				message.author.did !== core.viewer.did,
		);

		if (first < 0) return undefined;

		const before =
			list[first - 1]?.rkey ??
			(state.predecessor &&
			through >= state.predecessor &&
			untrack(state.cursor)
				? through
				: undefined);

		return { before, first: list[first]?.rkey };
	};

	const enter = (fresh: boolean) => {
		deps.touchFeed(ref);

		if (!ready()) return undefined;

		const current = unread.unread[community]?.[skeyOf(ref)];

		const through = newerCursor(
			state.readThrough,
			unread.knownReadState(ref)?.cursor,
		);

		if (!current?.hasUnread || !through) {
			if (fresh) state.setUnreadAfter(undefined);

			return undefined;
		}

		const found = unreadFrom(through);

		if (!found) {
			if (fresh) state.setUnreadAfter(undefined);

			return undefined;
		}

		state.setUnreadAfter(found.before);

		return found.first;
	};

	const markRead = () => {
		const thread = untrack(() => threads.findThread(ref));

		if (thread) {
			threads.markThreadSeen(ref);

			const ids = untrack(notifications.items)
				.filter((entry) => entry.thread === ref && !entry.seenAt)
				.map((entry) => entry.id);

			if (ids.length) void notifications.markRead(ids).catch(() => {});
		}

		if (!ready()) return;

		const behind = !!untrack(state.gap);

		if (state.provisionalFrom === undefined) {
			const newest = messages().at(-1);

			state.readThrough = newest ? placementOf(newest) : state.readThrough;
		}

		const through = state.readThrough;

		if (!through) return;

		const current = unread.unread[community]?.[skeyOf(ref)];
		const caughtUp = !behind && untrack(state.confirmed);

		if (caughtUp && (current?.hasUnread || current?.mentions)) {
			unread.setUnread(community, skeyOf(ref), {
				...current,
				hasUnread: false,
				mentions: 0,
			});
		}

		if (!thread && !behind) {
			const ids = untrack(notifications.items)
				.filter(
					(entry) =>
						entry.channel === ref &&
						!entry.thread &&
						!entry.seenAt &&
						!!entry.message &&
						placementOf(entry.message) <= through,
				)
				.map((entry) => entry.id);

			if (ids.length) void notifications.markRead(ids).catch(() => {});
		}

		if (caughtUp) unread.noteRead(ref, through);

		void core.source.markRead(ref, through).catch((error: unknown) => {
			log.warn("mark read failed", {
				code: classifyThrown(error, { method: "channel.markRead" }).code,
			});
		});
	};

	return { unreadFrom, enter, markRead };
};

export type FeedRead = ReturnType<typeof createFeedRead>;
