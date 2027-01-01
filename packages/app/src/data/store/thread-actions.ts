import { classifyThrown, createLogger } from "@colibri-social/lib";
import type {
	NotificationView,
	SpaceRef,
	ThreadView,
} from "@colibri-social/sdk";
import { createEffect, untrack } from "solid-js";
import { isPingNotification } from "../notification-alerts";
import { type createNotificationStore, isUnreadPing } from "../notifications";
import type { StoreCore } from "./core";
import type { Threads } from "./threads";
import type { Writes } from "./writes";

const log = createLogger("store");

const AUTO_FOLLOW_RETRY_MS = 5_000;

type ThreadActionDeps = {
	threads: Threads;
	outbox: Writes["outbox"];
	notifications: ReturnType<typeof createNotificationStore>;
	threadOpenedAt: (ref: SpaceRef) => number | undefined;
};

export const createThreadActions = (
	core: StoreCore,
	deps: ThreadActionDeps,
) => {
	const { source, viewer, channels, threadMemberLoads } = core;
	const { threads, outbox, notifications } = deps;
	const { patchThread, upsertThread, removeThread, findThread } = threads;

	const threadActions = {
		find: findThread,
		isGone: threads.isGone,
		homeOf: threads.homeOf,
		locate: threads.locate,
		forget: threads.forget,
		openedAt: deps.threadOpenedAt,
		anchorMessage: threads.anchorMessageOf,
		rename: (thread: ThreadView, name: string) =>
			patchThread(thread, { ...thread, name: name.trim() }, () =>
				source.updateThread({ thread: thread.space, name: name.trim() }),
			),
		setClosed: (thread: ThreadView, closed: boolean) =>
			patchThread(
				thread,
				{
					...thread,
					closedAt: closed
						? (new Date().toISOString() as ThreadView["closedAt"])
						: undefined,
				},
				() => source.updateThread({ thread: thread.space, closed }),
			),
		setLocked: (thread: ThreadView, locked: boolean) =>
			patchThread(thread, { ...thread, locked: locked || undefined }, () =>
				source.updateThread({ thread: thread.space, locked }),
			),
		follow: async (thread: ThreadView, follow: boolean) => {
			if (follow) {
				threads.pendingFollows.add(thread.space);
				threads.addThreadMember(thread.space, viewer.did);
			} else threads.pendingFollows.delete(thread.space);

			const wasLeft = source.preferences.leftAt(thread.space) !== undefined;

			void source.preferences.setLeft(thread.space, !follow);

			if (!follow && !thread.viewer.following) return;

			try {
				await patchThread(
					thread,
					{ ...thread, viewer: { ...thread.viewer, following: follow } },
					() =>
						source
							.followThread({ thread: thread.space, follow })
							.catch((error: unknown) => {
								if (follow) threads.pendingFollows.delete(thread.space);

								throw error;
							}),
				);
			} catch (error) {
				void source.preferences.setLeft(thread.space, wasLeft);

				throw error;
			}

			void threadMemberLoads.get(thread.space)?.refresh();
		},
		leftAt: (ref: SpaceRef) => source.preferences.leftAt(ref),
		markRead: (thread: ThreadView) => {
			const ids = notifications
				.items()
				.filter((entry) => entry.thread === thread.space && !entry.seenAt)
				.map((entry) => entry.id);

			if (ids.length) void notifications.markRead(ids).catch(() => {});

			channels.get(thread.space)?.clearUnreadMarker();

			return patchThread(
				thread,
				{
					...thread,
					viewer: { ...thread.viewer, hasUnread: false, unreadMentions: 0 },
				},
				() => source.markRead(thread.space),
			);
		},
		remove: async (thread: ThreadView) => {
			removeThread(thread);

			try {
				await outbox.enqueue({ t: "deleteThread", thread: thread.space })
					.settled;
			} catch (error) {
				upsertThread(thread);

				throw error;
			}
		},
		repoint: async (thread: ThreadView, target: SpaceRef) => {
			upsertThread({ ...thread, channel: target });

			try {
				upsertThread(
					await source.repoint({ thread: thread.space, channel: target }),
				);
			} catch (error) {
				upsertThread(thread);

				throw error;
			}

			void threadMemberLoads.get(thread.space)?.refresh();
		},
	};

	const autoFollowing = new Set<SpaceRef>();

	const autoFollow = (ref: SpaceRef, lookup: boolean, retried = false) => {
		if (autoFollowing.has(ref)) return;

		const known = untrack(() => findThread(ref));

		if (known?.viewer.following) return;
		if (!known && !lookup) return;

		autoFollowing.add(ref);

		const resolved = known ? Promise.resolve(known) : source.getThread(ref);

		void resolved
			.then((thread) => {
				if (!known) upsertThread(thread);

				return thread.viewer.following
					? undefined
					: threadActions.follow(thread, true);
			})
			.catch((thrown: unknown) => {
				const failure = classifyThrown(thrown, {
					method: "thread.autoFollow",
				});

				log.warn("thread auto-follow failed", { code: failure.code, retried });

				if (retried) return;

				setTimeout(() => autoFollow(ref, lookup, true), AUTO_FOLLOW_RETRY_MS);
			})
			.finally(() => autoFollowing.delete(ref));
	};

	outbox.subscribe((event) => {
		if (event.type !== "sent" || event.entry.op.t !== "send") return;

		void source.preferences.setLeft(event.entry.op.channel, false);
		autoFollow(event.entry.op.channel, false);
	});

	const pingedFrom = (view: NotificationView) => {
		if (!view.thread || !isPingNotification(view)) return false;
		if (view.author?.did === viewer.did) return false;

		if (view.author && source.preferences.isBlocked(view.author.did)) {
			return false;
		}

		return true;
	};

	const followedPings = new Set<string>();

	createEffect(() => {
		if (!source.preferences.loaded()) return;

		for (const view of notifications.items()) {
			if (followedPings.has(view.id) || !isUnreadPing(view) || !view.thread) {
				continue;
			}

			followedPings.add(view.id);

			if (!pingedFrom(view)) continue;

			const thread = view.thread as SpaceRef;
			const leftAt = untrack(() => source.preferences.leftAt(thread));

			if (leftAt !== undefined && leftAt >= Date.parse(view.indexedAt)) {
				continue;
			}

			autoFollow(thread, true);
		}
	});

	source.subscribe((event) => {
		if (event.$type !== "notificationEvent") return;

		const view = event.notification;

		if (!view.thread || !pingedFrom(view)) return;

		void source.preferences.setLeft(view.thread, false);
		autoFollow(view.thread, true);
	});

	return threadActions;
};
