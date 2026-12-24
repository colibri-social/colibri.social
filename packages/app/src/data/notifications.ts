import { classifyThrown, createLogger } from "@colibri-social/lib";
import {
	type Datetime,
	type Did,
	type NotificationView,
	placementOf,
	type SpaceRef,
} from "@colibri-social/sdk";
import type { NotificationLevel } from "@colibri-social/sdk/preferences";
import { batch, createSignal } from "solid-js";
import { isPingNotification } from "./notification-alerts";
import type { PreferenceStore } from "./preferences/store";
import type { DataSource } from "./source";

const MAX_PAGES = 4;
const SEEN_CONCURRENCY = 4;

const log = createLogger("notifications");

export type NotificationStatus = "loading" | "ready" | "error";

export const isUnread = (notification: NotificationView) => {
	return !notification.seenAt;
};

export const isUnreadPing = (notification: NotificationView) => {
	return isUnread(notification) && isPingNotification(notification);
};

export type NotificationSeenListener = (
	views: readonly NotificationView[],
	seen: boolean,
) => void;

type SeenRequest = {
	input: Parameters<DataSource["updateSeenForMessage"]>[0];
	entries: NotificationView[];
};

export const createNotificationStore = (
	source: DataSource,
	onSeenChange?: NotificationSeenListener,
) => {
	const [all, setItems] = createSignal<readonly NotificationView[]>([]);
	const [clearedAt, setClearedAt] = createSignal<number>();
	const forgotten = new Set<string>();
	const marking = new Set<string>();
	const moved = new Set<string>();

	const fromUnblocked = (entry: NotificationView) => {
		return !source.preferences.isBlocked(entry.author.did);
	};

	const items = () => {
		const cutoff = clearedAt();

		return all().filter(
			(entry) =>
				fromUnblocked(entry) &&
				(cutoff === undefined || Date.parse(entry.indexedAt) > cutoff),
		);
	};

	const advanceClear = (at: Datetime) => {
		return setClearedAt((current) => Math.max(current ?? 0, Date.parse(at)));
	};

	const [status, setStatus] = createSignal<NotificationStatus>("loading");

	const load = async (quiet = false) => {
		if (!quiet) setStatus("loading");

		try {
			const all: NotificationView[] = [];
			let cursor: string | undefined;
			let pages = 0;

			do {
				const page = await source.listNotifications({ limit: 100, cursor });

				all.push(...page.items.filter((entry) => !forgotten.has(entry.id)));
				cursor = page.cursor;
				pages += 1;
			} while (cursor && pages < MAX_PAGES);

			batch(() => {
				setItems((current) => {
					const known = new Set(all.map((entry) => entry.id));
					const live = current.filter((entry) => !known.has(entry.id));

					return [...live, ...all];
				});

				setStatus("ready");
			});
		} catch {
			if (!quiet || status() !== "ready") setStatus("error");
		}
	};

	const applySeenMessage = (
		seenAt: Datetime,
		message: { did: string; rkey: string },
	) => {
		const targets = all().filter(
			(entry) =>
				isUnread(entry) &&
				entry.message?.author.did === message.did &&
				entry.message.rkey === message.rkey,
		);

		if (targets.length === 0) return;

		patch(new Set(targets.map((entry) => entry.id)), seenAt);
		onSeenChange?.(targets, true);
	};

	const drop = (matches: (entry: NotificationView) => boolean) => {
		const targets = all().filter(matches);

		if (targets.length === 0) return;

		const ids = new Set(targets.map((entry) => entry.id));
		const unseen = targets.filter(isUnread);

		setItems((current) => current.filter((entry) => !ids.has(entry.id)));

		if (unseen.length > 0) onSeenChange?.(unseen, true);
	};

	const dropMessage = (channel: SpaceRef, rkey: string) => {
		drop(
			(entry) =>
				(entry.thread ?? entry.channel) === channel &&
				entry.message?.rkey === rkey,
		);
	};

	const movedKey = (place: SpaceRef, rkey: string) => {
		return `${place} ${rkey}`;
	};

	const markMoved = (place: SpaceRef, rkeys: readonly string[]) => {
		for (const rkey of rkeys) moved.add(movedKey(place, rkey));
	};

	const unmarkMoved = (place: SpaceRef, rkeys: readonly string[]) => {
		return (
			rkeys.filter((rkey) => moved.delete(movedKey(place, rkey))).length > 0
		);
	};

	const isMoved = (entry: NotificationView) => {
		const rkey = entry.message?.rkey;

		return !!rkey && moved.has(movedKey(entry.thread ?? entry.channel, rkey));
	};

	const adoptRead = (channel: SpaceRef, through: string) => {
		const targets = all().filter(
			(entry) =>
				isUnread(entry) &&
				entry.channel === channel &&
				!entry.thread &&
				!!entry.message &&
				placementOf(entry.message) <= through,
		);

		if (targets.length === 0) return;

		patch(
			new Set(targets.map((entry) => entry.id)),
			new Date().toISOString() as Datetime,
		);

		onSeenChange?.(targets, true);
	};

	const forget = (ids: readonly string[]) => {
		for (const id of ids) forgotten.add(id);

		drop((entry) => forgotten.has(entry.id));
	};

	const applySeen = (seenAt: Datetime, unread: number, global: boolean) => {
		if (global) {
			const cutoff = Date.parse(seenAt);

			const targets = all().filter(
				(entry) => isUnread(entry) && Date.parse(entry.indexedAt) <= cutoff,
			);

			if (targets.length > 0) {
				patch(new Set(targets.map((entry) => entry.id)), seenAt);
				onSeenChange?.(targets, true);
			}
		}

		if (
			global &&
			status() === "ready" &&
			all().filter((entry) => isUnreadPing(entry) && fromUnblocked(entry))
				.length !== unread
		) {
			void load();
		}
	};

	source.subscribe((event) => {
		if (event.$type === "seenEvent") {
			if (event.clearedAt) advanceClear(event.clearedAt);
			if (event.message) applySeenMessage(event.seenAt, event.message);

			applySeen(event.seenAt, event.unread, !event.channel);

			return;
		}

		if (event.$type !== "notificationEvent") return;

		const next = event.notification;

		setItems((current) =>
			current.some((entry) => entry.id === next.id)
				? current
				: [next, ...current],
		);
	});

	const patch = (ids: ReadonlySet<string>, seenAt: Datetime | undefined) => {
		return setItems((current) =>
			current.map((entry) => {
				if (!ids.has(entry.id)) return entry;

				const copy = { ...entry };

				if (seenAt) copy.seenAt = seenAt;
				else delete copy.seenAt;

				return copy;
			}),
		);
	};

	const markRead = async (ids: readonly string[]) => {
		const wanted = new Set(ids);

		const targets = all().filter(
			(entry) =>
				wanted.has(entry.id) && isUnread(entry) && !marking.has(entry.id),
		);

		if (targets.length === 0) return;

		patch(
			new Set(targets.map((entry) => entry.id)),
			new Date().toISOString() as Datetime,
		);

		onSeenChange?.(targets, true);

		const requests = new Map<string, SeenRequest>();

		for (const entry of targets) {
			marking.add(entry.id);

			if (!entry.message) continue;

			const channel = entry.thread ?? entry.channel;
			const key = `${channel} ${entry.message.author.did} ${entry.message.rkey}`;
			const existing = requests.get(key);

			if (existing) {
				existing.entries.push(entry);

				continue;
			}

			requests.set(key, {
				input: {
					channel,
					message: {
						did: entry.message.author.did,
						rkey: entry.message.rkey,
					},
				},
				entries: [entry],
			});
		}

		const reverted: NotificationView[] = [];
		const unreachable: string[] = [];
		let failure: unknown;

		const send = async (request: SeenRequest) => {
			try {
				await source.updateSeenForMessage(request.input);
			} catch (thrown) {
				const classified = classifyThrown(thrown, {
					method: "notification.updateSeenForMessage",
				});

				if (classified.code === "MessageNotFound") {
					log.debug("seen message is gone", { code: classified.code });

					return;
				}

				if (classified.code === "ChannelNotFound") {
					log.debug("seen channel is gone", { code: classified.code });
					unreachable.push(...request.entries.map((entry) => entry.id));

					return;
				}

				reverted.push(...request.entries);
				failure ??= classified;
			}
		};

		const queue = [...requests.values()];

		const worker = async () => {
			for (let next = queue.shift(); next; next = queue.shift()) {
				await send(next);
			}
		};

		try {
			await Promise.all(
				Array.from(
					{ length: Math.min(SEEN_CONCURRENCY, queue.length) },
					worker,
				),
			);
		} finally {
			for (const entry of targets) marking.delete(entry.id);
		}

		if (unreachable.length > 0) forget(unreachable);

		if (reverted.length > 0) {
			patch(new Set(reverted.map((entry) => entry.id)), undefined);
			onSeenChange?.(reverted, false);
		}

		if (failure) throw failure;
	};

	const markAllRead = async () => {
		const targets = all().filter(isUnread);

		if (targets.length === 0) return;

		const keys = new Set(targets.map((entry) => entry.id));
		const seenAt = new Date().toISOString() as Datetime;

		patch(keys, seenAt);
		onSeenChange?.(targets, true);

		try {
			await source.updateSeen({ seenAt });
		} catch (error) {
			patch(keys, undefined);
			onSeenChange?.(targets, false);

			throw error;
		}
	};

	const clear = async () => {
		const previous = clearedAt();
		const at = new Date().toISOString() as Datetime;
		const targets = all().filter(isUnread);
		const keys = new Set(targets.map((entry) => entry.id));

		advanceClear(at);
		patch(keys, at);

		if (targets.length > 0) onSeenChange?.(targets, true);

		try {
			await source.clearNotifications({ clearedAt: at });
		} catch (error) {
			setClearedAt(previous);
			patch(keys, undefined);

			if (targets.length > 0) onSeenChange?.(targets, false);

			throw error;
		}
	};

	void load();

	return {
		items,
		status,
		unreadCount: () => items().filter(isUnreadPing).length,
		reload: () => load(),
		refresh: () => load(status() === "ready"),
		markRead,
		markAllRead,
		adoptRead,
		clear,
		dropMessage,
		markMoved,
		unmarkMoved,
		isMoved,
		forget,
	};
};

export type SpaceNotificationLevel = NotificationLevel;

const DEFAULT_SPACE_NOTIFICATION_LEVEL: SpaceNotificationLevel =
	"mentionsAndReplies";

type SpaceMuteSource = Pick<
	PreferenceStore,
	"isMuted" | "setMuted" | "notificationLevel" | "spaceLevel" | "setSpaceLevel"
>;

const createLocalMutes = (): SpaceMuteSource => {
	const [muted, setMutedSet] = createSignal<ReadonlySet<string>>(new Set());

	const [levels, setLevels] = createSignal<
		Readonly<Record<string, SpaceNotificationLevel>>
	>({});

	return {
		isMuted: (subject) => subject.kind === "actor" && muted().has(subject.did),
		setMuted: async (subject, next) => {
			if (subject.kind !== "actor") return true;

			setMutedSet((current) => {
				if (current.has(subject.did) === next) return current;

				const copy = new Set(current);

				if (next) copy.add(subject.did);
				else copy.delete(subject.did);

				return copy;
			});

			return true;
		},
		notificationLevel: () => DEFAULT_SPACE_NOTIFICATION_LEVEL,
		spaceLevel: (community) => levels()[community],
		setSpaceLevel: async (community, level) => {
			setLevels((current) => {
				const { [community]: _, ...rest } = current;

				return level ? { ...rest, [community]: level } : rest;
			});

			return true;
		},
	};
};

export const createSpaceNotificationPrefs = (
	preferences: SpaceMuteSource = createLocalMutes(),
) => {
	return {
		isMuted: (space: string) =>
			preferences.isMuted({ kind: "actor", did: space as Did }),
		setMuted: (space: string, next: boolean) => {
			void preferences.setMuted({ kind: "actor", did: space as Did }, next);
		},
		level: (space: string) =>
			preferences.spaceLevel(space) ?? preferences.notificationLevel(),
		ownLevel: (space: string) => preferences.spaceLevel(space),
		setLevel: (space: string, level: SpaceNotificationLevel | undefined) => {
			void preferences.setSpaceLevel(space as Did, level);
		},
	};
};

type SpaceNotificationPrefs = ReturnType<typeof createSpaceNotificationPrefs>;

const spacePrefsByOwner = new WeakMap<object, SpaceNotificationPrefs>();

export const spaceNotificationPrefs = (owner: object) => {
	const owned = (owner as { spaceNotifications?: SpaceNotificationPrefs })
		.spaceNotifications;

	if (owned) return owned;

	const existing = spacePrefsByOwner.get(owner);

	if (existing) return existing;

	const created = createSpaceNotificationPrefs();

	spacePrefsByOwner.set(owner, created);

	return created;
};

export const mutedTotals = <T extends { hasUnread: boolean; mentions: number }>(
	totals: T,
	muted: boolean,
): T => {
	return muted ? { ...totals, hasUnread: false, mentions: 0 } : totals;
};
