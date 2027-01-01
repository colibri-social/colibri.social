import type {
	Did,
	NotificationView,
	SpaceRef,
	ThreadView,
} from "@colibri-social/sdk";
import { threadRef } from "../ids";
import { type createNotificationStore, isUnreadPing } from "../notifications";
import { isJoinedThread } from "../thread-relevance";
import type { StoreCore } from "./core";
import { muteSubjectOf } from "./helpers";
import type { UnreadState } from "./types";
import type { UnreadStore } from "./unread";

type ThreadTotalsDeps = {
	community: Did;
	unread: UnreadStore;
	notifications: ReturnType<typeof createNotificationStore>;
};

export const createThreadTotals = (core: StoreCore, deps: ThreadTotalsDeps) => {
	const { source, threadLoads, viewer } = core;
	const { community, unread, notifications } = deps;

	const loadedThread = (ref: SpaceRef): ThreadView | undefined => {
		for (const load of threadLoads.values()) {
			const found = load.peek?.()?.find((entry) => entry.space === ref);

			if (found) return found;
		}

		return undefined;
	};

	const unseenPings = () => {
		const pings = new Map<SpaceRef, NotificationView[]>();

		for (const view of notifications.items()) {
			if (view.community !== community || !view.thread) continue;
			if (!isUnreadPing(view)) continue;

			const ref = view.thread as SpaceRef;

			pings.set(ref, [...(pings.get(ref) ?? []), view]);
		}

		return pings;
	};

	const threadUnread = (
		ref: SpaceRef,
		entry: UnreadState | undefined,
		pings: readonly NotificationView[],
	): UnreadState => {
		const leftAt = source.preferences.leftAt(ref);

		const mentions =
			leftAt === undefined
				? Math.max(entry?.mentions ?? 0, pings.length)
				: pings.filter((view) => Date.parse(view.indexedAt) > leftAt).length;

		if (mentions > 0) return { hasUnread: true, mentions };

		if (!entry?.hasUnread || leftAt !== undefined) {
			return { hasUnread: false, mentions: 0 };
		}

		const thread = loadedThread(ref);

		const joined =
			entry.thread === "joined" ||
			(!!thread &&
				isJoinedThread(thread, {
					mentions: 0,
					repliedTo: false,
					viewer: viewer.did,
				}));

		return { hasUnread: joined && !thread?.closedAt, mentions: 0 };
	};

	return (): UnreadState => {
		const pings = unseenPings();
		const entries = new Map<SpaceRef, UnreadState>();

		for (const [slug, entry] of Object.entries(
			unread.unread[community] ?? {},
		)) {
			if (entry.thread) entries.set(threadRef(community, slug), entry);
		}

		const totals: UnreadState = { hasUnread: false, mentions: 0 };

		for (const ref of new Set([...entries.keys(), ...pings.keys()])) {
			if (source.preferences.isMuted(muteSubjectOf(ref))) continue;

			const state = threadUnread(ref, entries.get(ref), pings.get(ref) ?? []);

			totals.hasUnread ||= state.hasUnread;
			totals.mentions += state.mentions;
		}

		return totals;
	};
};
