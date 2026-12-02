import { ColibriError } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import { createMockSource, setLatency } from "./mock/source";
import { createNotificationStore } from "./notifications";
import { createDataStore } from "./store";

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const setup = async () => {
	setLatency(0);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	await until(() => store.notifications.status() === "ready");

	return { source, store };
};

describe("notification store", () => {
	it("adds live notifications once and counts them as unread", async () => {
		const { source, store } = await setup();
		const before = store.notifications.unreadCount();
		const sample = store.notifications.items()[0];

		if (!sample) throw new Error("no notifications");

		const live = {
			...sample,
			id: "live:1",
			indexedAt: new Date().toISOString(),
		};

		delete (live as { seenAt?: string }).seenAt;
		source.emit({ $type: "notificationEvent", notification: live as never });
		source.emit({ $type: "notificationEvent", notification: live as never });
		expect(store.notifications.items()[0]?.id).toBe("live:1");
		expect(store.notifications.unreadCount()).toBe(before + 1);
	});

	it("never reloads the whole list for a channel's seen event", async () => {
		const { source, store } = await setup();
		const unread = store.notifications.unreadCount();

		expect(unread).toBeGreaterThan(0);

		let loads = 0;
		const list = source.listNotifications;

		source.listNotifications = (params) => {
			loads += 1;

			return list(params);
		};

		const channel = store.notifications
			.items()
			.find((entry) => entry.channel)?.channel;

		if (!channel) throw new Error("no channel notification");

		for (let round = 0; round < 3; round += 1) {
			source.emit({
				$type: "seenEvent",
				channel,
				unread: 0,
				seenAt: new Date().toISOString() as never,
			});
		}

		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(loads).toBe(0);

		source.emit({
			$type: "seenEvent",
			unread: unread + 5,
			seenAt: new Date(0).toISOString() as never,
		} as never);

		await until(() => loads === 1);
	});

	it("rolls back an optimistic mark read when the server fails", async () => {
		const { source, store } = await setup();
		const target = store.notifications.items().find((entry) => !entry.seenAt);

		if (!target) throw new Error("no unread notification");

		source.updateSeenForMessage = async () => {
			throw new Error("offline");
		};

		const marking = store.notifications.markRead([target.id]);

		expect(
			store.notifications.items().find((entry) => entry.id === target.id)
				?.seenAt,
		).toBeTruthy();

		await expect(marking).rejects.toThrow("offline");

		expect(
			store.notifications.items().find((entry) => entry.id === target.id)
				?.seenAt,
		).toBeUndefined();
	});

	it("forgets notifications whose channel is gone instead of rolling back", async () => {
		const { source, store } = await setup();

		const targets = store.notifications
			.items()
			.filter((entry) => !entry.seenAt && entry.message);

		if (targets.length < 2) throw new Error("no unread notifications");

		const [gone, kept] = targets as [
			(typeof targets)[number],
			(typeof targets)[number],
		];

		const goneChannel = gone.thread ?? gone.channel;
		let calls = 0;

		source.updateSeenForMessage = async (input) => {
			calls += 1;

			if (
				input.channel === goneChannel &&
				input.message.rkey === gone.message?.rkey
			) {
				throw new ColibriError({ code: "ChannelNotFound" });
			}
		};

		await store.notifications.markRead([gone.id, kept.id]);

		const byId = (id: string) => {
			return store.notifications.items().find((entry) => entry.id === id);
		};

		expect(byId(gone.id)).toBeUndefined();
		expect(byId(kept.id)?.seenAt).toBeTruthy();

		await store.notifications.markRead([gone.id, kept.id]);

		expect(calls).toBe(2);
	});

	it("rolls back only the notifications whose request failed", async () => {
		const { source, store } = await setup();

		const targets = store.notifications
			.items()
			.filter((entry) => !entry.seenAt && entry.message);

		if (targets.length < 2) throw new Error("no unread notifications");

		const [failing, passing] = targets as [
			(typeof targets)[number],
			(typeof targets)[number],
		];

		source.updateSeenForMessage = async (input) => {
			if (input.message.rkey === failing.message?.rkey) {
				throw new Error("offline");
			}
		};

		await expect(
			store.notifications.markRead([failing.id, passing.id]),
		).rejects.toThrow("offline");

		const byId = (id: string) => {
			return store.notifications.items().find((entry) => entry.id === id);
		};

		expect(byId(failing.id)?.seenAt).toBeUndefined();
		expect(byId(passing.id)?.seenAt).toBeTruthy();
	});

	it("sends one request per message and at most four at a time", async () => {
		const { source, store } = await setup();

		const targets = store.notifications
			.items()
			.filter((entry) => !entry.seenAt && entry.message);

		if (targets.length < 5) throw new Error("not enough unread notifications");

		const messages = new Set(
			targets.map(
				(entry) =>
					`${entry.thread ?? entry.channel} ${entry.message?.author.did} ${entry.message?.rkey}`,
			),
		);

		let active = 0;
		let peak = 0;
		let calls = 0;

		source.updateSeenForMessage = async () => {
			calls += 1;
			active += 1;
			peak = Math.max(peak, active);

			await new Promise((resolve) => setTimeout(resolve, 5));

			active -= 1;
		};

		await store.notifications.markRead(targets.map((entry) => entry.id));

		expect(calls).toBe(messages.size);
		expect(peak).toBeLessThanOrEqual(4);
	});

	it("forgets notifications for the session and reports unseen ones", async () => {
		setLatency(0);

		const source = createMockSource({ live: false });
		const reported: string[] = [];

		const store = createNotificationStore(source, (views, seen) => {
			if (seen) reported.push(...views.map((view) => view.id));
		});

		await until(() => store.status() === "ready");

		const unseen = store.items().find((entry) => !entry.seenAt);
		const seen = store.items().find((entry) => !!entry.seenAt);

		if (!unseen || !seen) throw new Error("no mixed notifications");

		store.forget([unseen.id, seen.id]);

		const present = () => {
			return store
				.items()
				.filter((entry) => entry.id === unseen.id || entry.id === seen.id);
		};

		expect(present()).toEqual([]);
		expect(reported).toEqual([unseen.id]);

		await store.reload();

		expect(present()).toEqual([]);
	});

	it("marks a channel's pings up to a read position from another device as seen", async () => {
		setLatency(0);

		const source = createMockSource({ live: false });
		const reported: string[] = [];

		const store = createNotificationStore(source, (views, seen) => {
			if (seen) reported.push(...views.map((view) => view.id));
		});

		await until(() => store.status() === "ready");

		const target = store
			.items()
			.find((entry) => !entry.seenAt && !entry.thread && entry.message);

		if (!target?.message) throw new Error("no unread channel notification");

		let calls = 0;

		source.updateSeenForMessage = async () => {
			calls += 1;
		};

		const unseenIn = (channel: string) => {
			return store
				.items()
				.filter(
					(entry) =>
						entry.channel === channel && !entry.thread && !entry.seenAt,
				);
		};

		const later = unseenIn(target.channel).filter(
			(entry) => (entry.message?.rkey ?? "") > (target.message?.rkey ?? ""),
		);

		store.adoptRead(target.channel, target.message.rkey);

		expect(
			store.items().find((entry) => entry.id === target.id)?.seenAt,
		).toBeTruthy();

		expect(reported).toContain(target.id);
		expect(unseenIn(target.channel)).toEqual(later);
		expect(calls).toBe(0);
	});

	it("persists mark all read in the source", async () => {
		const { source, store } = await setup();

		await store.notifications.markAllRead();
		expect(store.notifications.unreadCount()).toBe(0);

		const page = await source.listNotifications({ limit: 100 });

		expect(page.items.every((entry) => !!entry.seenAt)).toBe(true);
	});

	it("clears the inbox until new notifications arrive", async () => {
		const { source, store } = await setup();
		const sample = store.notifications.items()[0];

		if (!sample) throw new Error("no notifications");

		await store.notifications.clear();
		expect(store.notifications.items()).toHaveLength(0);
		expect(store.notifications.unreadCount()).toBe(0);

		const page = await source.listNotifications({ limit: 100 });

		expect(page.items).toHaveLength(0);
		await store.notifications.reload();
		expect(store.notifications.items()).toHaveLength(0);

		const live = {
			...sample,
			id: "live:cleared",
			indexedAt: new Date(Date.now() + 1000).toISOString(),
		};

		delete (live as { seenAt?: string }).seenAt;
		source.emit({ $type: "notificationEvent", notification: live as never });

		expect(store.notifications.items().map((entry) => entry.id)).toEqual([
			"live:cleared",
		]);

		expect(store.notifications.unreadCount()).toBe(1);
	});

	it("restores the inbox when clearing fails", async () => {
		const { source, store } = await setup();
		const before = store.notifications.items().length;
		const unread = store.notifications.unreadCount();

		source.clearNotifications = async () => {
			throw new Error("offline");
		};

		const clearing = store.notifications.clear();

		expect(store.notifications.items()).toHaveLength(0);
		await expect(clearing).rejects.toThrow("offline");
		expect(store.notifications.items()).toHaveLength(before);
		expect(store.notifications.unreadCount()).toBe(unread);
	});

	it("clears the inbox when another device clears it", async () => {
		const { source, store } = await setup();

		expect(store.notifications.items().length).toBeGreaterThan(0);

		const clearedAt = new Date().toISOString() as never;

		source.emit({
			$type: "seenEvent",
			unread: 0,
			seenAt: clearedAt,
			clearedAt,
		});

		expect(store.notifications.items()).toHaveLength(0);
		expect(store.notifications.unreadCount()).toBe(0);
	});

	it("hides a blocked author's notifications and restores them on unblock", async () => {
		const { source, store } = await setup();

		const sample = store.notifications
			.items()
			.find((entry) => entry.author.did !== store.viewer.did);

		if (!sample) throw new Error("no notifications");

		const blocked = sample.author.did;

		const fromBlocked = () => {
			return store.notifications
				.items()
				.filter((entry) => entry.author.did === blocked);
		};

		const held = fromBlocked().length;
		const unread = store.notifications.unreadCount();

		const heldPings = fromBlocked().filter(
			(entry) =>
				!entry.seenAt && (entry.kind === "mention" || entry.kind === "reply"),
		).length;

		await source.preferences.setBlocked(blocked, true);

		expect(fromBlocked()).toHaveLength(0);
		expect(store.notifications.unreadCount()).toBe(unread - heldPings);

		const live = {
			...sample,
			id: "live:blocked",
			indexedAt: new Date().toISOString(),
		};

		delete (live as { seenAt?: string }).seenAt;
		source.emit({ $type: "notificationEvent", notification: live as never });

		expect(fromBlocked()).toHaveLength(0);

		await source.preferences.setBlocked(blocked, false);

		expect(fromBlocked()).toHaveLength(held + 1);
	});

	it("never blocks the viewer", async () => {
		const { source, store } = await setup();

		await source.preferences.setBlocked(store.viewer.did, true);

		expect(source.preferences.isBlocked(store.viewer.did)).toBe(false);
		expect(source.preferences.blocks()).toEqual([]);
	});
});
