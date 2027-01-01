import {
	classifyThrown,
	createLogger,
	isThreadSpace,
} from "@colibri-social/lib";
import {
	type Did,
	type MessageView,
	placementOf,
	type SpaceRef,
} from "@colibri-social/sdk";
import { untrack } from "solid-js";
import { skeyOf } from "../ids";
import { isPingNotification } from "../notification-alerts";
import type { createNotificationStore } from "../notifications";
import { createRecordStore } from "../record-store";
import { appVisible } from "../visibility";
import type { StoreCore } from "./core";
import { newerCursor } from "./feed-order";
import { communityOfRef, readKey, seededUnread } from "./helpers";
import type { Summaries } from "./summaries";
import type { ReadState, UnreadState } from "./types";

const log = createLogger("store");
const READ_FRESH_TIMEOUT_MS = 1_500;

type NotificationStore = ReturnType<typeof createNotificationStore>;

export const createUnread = (
	core: StoreCore,
	lastMessages: Summaries["lastMessages"],
) => {
	const { source, feedControls, onScreen, isViewing, viewer } = core;
	const readStates = new Map<string, ReadState>();
	const cachedReads = new Map<string, ReadState>();

	const unreadStates = createRecordStore<Record<string, UnreadState>>(
		seededUnread(core.snapshot),
	);

	const unread = unreadStates.state;

	const setUnread = (community: Did, slug: string, state: UnreadState) => {
		return unreadStates.update(community, (entries) => ({
			...entries,
			[slug]: state,
		}));
	};

	const unreadLoads = new Map<Did, Promise<void>>();
	const loadEpochs = new Map<Did, string | undefined>();
	const freshEpochs = new Map<Did, string | undefined>();

	const forgetReadThreads = (
		community: Did,
		next: Record<string, UnreadState>,
	) => {
		for (const [slug, state] of Object.entries(unread[community] ?? {})) {
			const key = readKey(community, slug);

			if (!state.thread || next[slug]) continue;
			if (readStates.get(key)?.hasUnread) readStates.delete(key);
		}
	};

	const loadUnread = (community: Did): Promise<void> => {
		const epoch = core.currentEpoch();

		const load = source.listUnreadStatus(community).then(
			(statuses) => {
				const entries: Record<string, UnreadState> = {};

				for (const status of statuses) {
					const slug = skeyOf(status.channel);
					const key = readKey(community, slug);
					const local = readStates.get(key);
					const cursor = newerCursor(status.cursor, local?.cursor);
					const last = lastMessages[status.channel];
					const newest = last && placementOf(last);

					const readLocally =
						!!local &&
						!local.hasUnread &&
						cursor !== undefined &&
						cursor === local.cursor &&
						cursor !== status.cursor &&
						(newest === undefined || newest <= cursor);

					if (cursor) {
						feedControls.get(status.channel)?.adoptReadCursor(cursor);
					}

					readStates.set(key, {
						...(cursor ? { cursor } : {}),
						hasUnread: readLocally ? false : status.hasUnread,
					});

					const next = onScreen(status.channel)
						? {
								hasUnread: false,
								mentions: unread[community]?.[slug]?.mentions ?? 0,
							}
						: readLocally
							? { hasUnread: false, mentions: 0 }
							: {
									hasUnread: status.hasUnread,
									mentions: status.unreadMentions,
								};

					entries[slug] = isThreadSpace(status.channel)
						? { ...next, thread: "joined" }
						: next;
				}

				forgetReadThreads(community, entries);
				unreadStates.put(community, entries);
				freshEpochs.set(community, epoch);
			},
			(thrown: unknown) =>
				log.warn("unread status failed", {
					code: classifyThrown(thrown, { method: "unread.list" }).code,
				}),
		);

		unreadLoads.set(community, load);
		loadEpochs.set(community, epoch);

		return load;
	};

	const isFresh = (community: Did) => {
		return (
			freshEpochs.has(community) &&
			freshEpochs.get(community) === core.currentEpoch()
		);
	};

	const awaitFresh = (community: Did): Promise<void> => {
		if (isFresh(community)) return Promise.resolve();

		const epoch = core.currentEpoch();

		const pending =
			loadEpochs.has(community) && loadEpochs.get(community) === epoch
				? unreadLoads.get(community)
				: undefined;

		const timeout = new Promise<void>((resolve) => {
			setTimeout(resolve, READ_FRESH_TIMEOUT_MS);
		});

		return Promise.race([pending ?? loadUnread(community), timeout]);
	};

	const knownReadState = (ref: SpaceRef) => {
		return readStates.get(readKey(communityOfRef(ref), skeyOf(ref)));
	};

	const readStateOf = (ref: SpaceRef): Promise<ReadState | undefined> => {
		const known = knownReadState(ref);

		if (known) return Promise.resolve(known);

		const community = communityOfRef(ref);

		return (unreadLoads.get(community) ?? loadUnread(community)).then(
			() =>
				knownReadState(ref) ?? cachedReads.get(readKey(community, skeyOf(ref))),
		);
	};

	const noteRead = (ref: SpaceRef, cursor?: string) => {
		const key = readKey(communityOfRef(ref), skeyOf(ref));
		const current = readStates.get(key);

		const next =
			cursor && (!current?.cursor || cursor > current.cursor)
				? cursor
				: current?.cursor;

		readStates.set(key, {
			...(next ? { cursor: next } : {}),
			hasUnread: false,
		});
	};

	const readsOf = (community: Did) => {
		const prefix = `${community} `;
		const reads: Record<string, ReadState> = {};

		for (const known of [cachedReads, readStates]) {
			for (const [key, state] of known) {
				if (key.startsWith(prefix)) reads[key.slice(prefix.length)] = state;
			}
		}

		return Object.keys(reads).length > 0 ? reads : undefined;
	};

	const threadStateOf = (
		ref: SpaceRef,
		current: UnreadState | undefined,
		notified: boolean,
	): Pick<UnreadState, "thread"> => {
		if (!isThreadSpace(ref)) return {};

		return {
			thread: notified || current?.thread === "joined" ? "joined" : "other",
		};
	};

	const markChannelUnread = (ref: SpaceRef, mentions = 0, notified = false) => {
		const community = communityOfRef(ref);
		const slug = skeyOf(ref);

		const current = unread[community]?.[slug] ?? {
			hasUnread: false,
			mentions: 0,
		};

		setUnread(community, slug, {
			hasUnread: true,
			mentions: current.mentions + mentions,
			...threadStateOf(ref, current, notified),
		});

		const key = readKey(community, slug);
		const known = readStates.get(key);

		if (known) readStates.set(key, { ...known, hasUnread: true });
	};

	const markUnread = (message: MessageView) => {
		const ref = message.channel;

		if (onScreen(ref)) return;
		if (message.author.did === viewer.did) return;

		markChannelUnread(ref);
	};

	const watchNotifications = (notifications: NotificationStore) => {
		const counted = new Set<string>();

		source.subscribe((event) => {
			if (event.$type !== "notificationEvent") return;

			const view = event.notification;

			if (view.seenAt || view.author?.did === viewer.did) return;
			if (view.author && source.preferences.isBlocked(view.author.did)) return;
			if (counted.has(view.id)) return;

			counted.add(view.id);

			const ref = view.channel as SpaceRef;
			const mentions = isPingNotification(view) ? 1 : 0;
			const target = (view.thread as SpaceRef | undefined) ?? ref;

			if (!isViewing(target)) {
				markChannelUnread(target, mentions, true);

				return;
			}

			const community = communityOfRef(target);
			const slug = skeyOf(target);
			const state = unread[community]?.[slug];

			if (mentions) {
				setUnread(community, slug, {
					hasUnread: !!state?.hasUnread,
					mentions: (state?.mentions ?? 0) + mentions,
					...threadStateOf(target, state, true),
				});
			}

			if (untrack(appVisible)) {
				void notifications.markRead([view.id]).catch(() => {});
			}
		});
	};

	return {
		unread,
		unreadStates,
		setUnread,
		readStates,
		cachedReads,
		unreadLoads,
		loadUnread,
		isFresh,
		awaitFresh,
		knownReadState,
		readStateOf,
		noteRead,
		readsOf,
		markUnread,
		watchNotifications,
	};
};

export type UnreadStore = ReturnType<typeof createUnread>;
