import { ColibriError } from "@colibri-social/lib";
import type {
	CommunityView,
	Did,
	GifView,
	SpaceRef,
} from "@colibri-social/sdk";
import {
	DEFAULT_PREFERENCES,
	fromWire,
	mergeEmojiUsage,
	type PreferenceBackend,
	type Preferences,
	pruneEmojiUsage,
} from "@colibri-social/sdk/preferences";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_REMOTE_CONTROLS } from "../remote/source";
import { doubleTapReactionChange } from "./client";
import { createMemoryPreferenceBackend } from "./memory";
import { orderCommunities } from "./order";
import { createPreferenceStore, preferencesSnapshotKey } from "./store";

const VIEWER = "did:plc:viewer";
const KEY = preferencesSnapshotKey(VIEWER);
const SPACE = "did:plc:space" as Did;
const OTHER = "did:plc:other" as Did;

const CHANNEL =
	`at://${SPACE}/space/social.colibri.beta.channel.text/general` as SpaceRef;

const THREAD =
	`at://${SPACE}/space/social.colibri.beta.channel.thread/t1` as SpaceRef;

const GIF: GifView = {
	id: "gif-1",
	url: "https://gif.test/1.gif",
	previewUrl: "https://gif.test/1.webp",
	width: 200,
	height: 100,
};

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;

	const promise = new Promise<T>((done, fail) => {
		resolve = done;
		reject = fail;
	});

	return { promise, resolve, reject };
};

const prefs = (overrides: Partial<Preferences> = {}): Preferences => {
	return {
		...DEFAULT_PREFERENCES,
		...overrides,
	};
};

const storage = new Map<string, string>();

beforeEach(() => {
	storage.clear();

	vi.stubGlobal("localStorage", {
		getItem: (key: string) => storage.get(key) ?? null,
		setItem: (key: string, value: string) => storage.set(key, value),
		removeItem: (key: string) => storage.delete(key),
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const create = (backend: PreferenceBackend, onScopesRejected?: () => void) => {
	return createPreferenceStore({
		backend,
		controls: DEFAULT_REMOTE_CONTROLS,
		snapshotKey: KEY,
		onScopesRejected,
		composerWriteDelay: 20,
	});
};

describe("createPreferenceStore", () => {
	it("boots from the snapshot before the AppView answers", async () => {
		storage.set(
			KEY,
			JSON.stringify({
				preferences: prefs({
					notificationLevel: "nothing",
					client: { developerMode: true },
				}),
			}),
		);

		const load = deferred<Preferences>();
		const memory = createMemoryPreferenceBackend();
		const store = create({ ...memory.backend, load: () => load.promise });

		const refreshing = store.refresh();

		expect(store.notificationLevel()).toBe("nothing");
		expect(store.controls().developerMode).toBe(true);
		expect(store.controls().swipeLeftAction).toBe("members");

		load.resolve(prefs({ notificationLevel: "mentionsAndReplies" }));
		await refreshing;
		expect(store.notificationLevel()).toBe("mentionsAndReplies");

		expect(JSON.parse(storage.get(KEY) ?? "{}").preferences).toMatchObject({
			notificationLevel: "mentionsAndReplies",
		});
	});

	it("ignores a snapshot it cannot read", () => {
		storage.set(KEY, "{not json");

		const store = create(createMemoryPreferenceBackend().backend);

		expect(store.preferences()).toEqual(DEFAULT_PREFERENCES);
	});

	it("keeps controls across a reload", () => {
		const backend = createMemoryPreferenceBackend().backend;

		create(backend).setControls({ swipeLeftAction: "reply" });
		expect(create(backend).controls().swipeLeftAction).toBe("reply");
	});

	it("keeps the threads swipe across a reload", () => {
		const backend = createMemoryPreferenceBackend().backend;

		create(backend).setControls({ swipeLeftAction: "threads" });
		expect(create(backend).controls().swipeLeftAction).toBe("threads");
	});

	it("applies preferences from another session", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		store.adopt(prefs({ communityOrder: [OTHER, SPACE], shareActivity: true }));
		expect(store.communityOrder()).toEqual([OTHER, SPACE]);
		expect(store.shareActivity()).toBe(true);
	});

	it("skips echoes while a write is in flight and takes the last output", async () => {
		const memory = createMemoryPreferenceBackend();
		const put = deferred<Preferences>();

		const store = create({
			...memory.backend,
			putSettings: () => put.promise,
		});

		void store.setNotificationLevel("nothing");
		store.adopt(prefs({ notificationLevel: "all" }));
		expect(store.notificationLevel()).toBe("nothing");

		put.resolve(prefs({ notificationLevel: "nothing", shareActivity: true }));
		await store.settled();
		expect(store.shareActivity()).toBe(true);

		store.adopt(prefs({ notificationLevel: "all" }));
		expect(store.notificationLevel()).toBe("all");
	});

	it("writes the whole settings record and pushes only the change", async () => {
		const putSettings = vi.fn(async () => prefs());

		const store = create({
			...createMemoryPreferenceBackend().backend,
			putSettings,
		});

		store.adopt(prefs({ communityOrder: [SPACE] }));

		await store.setGifFavorite(GIF, true);

		expect(putSettings).toHaveBeenCalledWith(
			expect.objectContaining({
				notificationLevel: "mentionsAndReplies",
				communityOrder: [SPACE],
				shareActivity: false,
				gifFavorites: [GIF],
			}),
			{ gifFavorites: [GIF] },
		);
	});

	it("saves the emoji pack order with the settings record", async () => {
		const putSettings = vi.fn(async () => prefs());
		const order = ["at://did:plc:me/social.colibri.beta.emoji.pack/p1"];

		const store = create({
			...createMemoryPreferenceBackend().backend,
			putSettings,
		});

		const saved = store.setEmojiPackOrder(order);

		expect(store.emojiPackOrder()).toEqual(order);

		await saved;

		expect(putSettings).toHaveBeenCalledWith(
			expect.objectContaining({ emojiPackOrder: order }),
			{ emojiPackOrder: order },
		);
	});

	it("matches a GIF favorite by its URL", async () => {
		const putSettings = vi.fn(async () => prefs());

		const store = create({
			...createMemoryPreferenceBackend().backend,
			putSettings,
		});

		store.adopt(prefs({ gifFavorites: [GIF] }));

		await store.setGifFavorite({ ...GIF, id: GIF.url }, false);

		expect(putSettings).toHaveBeenCalledWith(expect.anything(), {
			gifFavorites: [],
		});
	});

	it("reloads the server state after a failed write", async () => {
		const memory = createMemoryPreferenceBackend({ shareActivity: false });

		const store = create({
			...memory.backend,
			putSettings: async () => {
				throw new ColibriError({ code: "Unexpected" });
			},
		});

		await store.setShareActivity(true);
		expect(store.shareActivity()).toBe(false);
	});

	it("asks for access again when a write is refused for scopes", async () => {
		const onScopesRejected = vi.fn();

		const store = create(
			{
				...createMemoryPreferenceBackend().backend,
				putSettings: async () => {
					throw new ColibriError({ code: "ScopesMissing" });
				},
			},
			onScopesRejected,
		);

		await store.setNotificationLevel("nothing");
		expect(onScopesRejected).toHaveBeenCalledOnce();
	});

	it("round trips a mute through a record and the full list", async () => {
		const memory = createMemoryPreferenceBackend({
			mutes: [
				{
					subject: { kind: "actor", did: OTHER },
					createdAt: "2026-10-01T00:00:00.000Z" as never,
				},
			],
		});

		const putMutes = vi.spyOn(memory.backend, "putMutes");
		const createMute = vi.spyOn(memory.backend, "createMute");
		const deleteMute = vi.spyOn(memory.backend, "deleteMute");
		const store = create(memory.backend);

		await store.refresh();

		await store.setMuted({ kind: "channel", channel: CHANNEL }, true);
		expect(store.isMuted({ kind: "channel", channel: CHANNEL })).toBe(true);
		expect(createMute).toHaveBeenCalledOnce();

		expect(putMutes.mock.lastCall?.[0].map((mute) => mute.subject)).toEqual([
			{ kind: "actor", did: OTHER },
			{ kind: "channel", channel: CHANNEL },
		]);

		const rkey = createMute.mock.lastCall?.[0];

		await store.setMuted({ kind: "channel", channel: CHANNEL }, false);
		expect(store.isMuted({ kind: "channel", channel: CHANNEL })).toBe(false);
		expect(deleteMute).toHaveBeenCalledWith(rkey);

		expect(memory.records().map((record) => record.key)).toEqual([
			`actor:${OTHER}`,
		]);

		expect(memory.state().mutes.map((mute) => mute.subject)).toEqual([
			{ kind: "actor", did: OTHER },
		]);

		await store.setMuted({ kind: "actor", did: OTHER }, false);
		expect(deleteMute).toHaveBeenLastCalledWith("seed0");
		expect(memory.state().mutes).toEqual([]);
	});

	it("keeps channel and thread mutes apart", async () => {
		const store = create(createMemoryPreferenceBackend().backend);

		await store.setMuted({ kind: "thread", thread: THREAD }, true);
		expect(store.isMuted({ kind: "thread", thread: THREAD })).toBe(true);
		expect(store.isMuted({ kind: "channel", channel: THREAD })).toBe(false);
	});

	it("serializes quick toggles", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);
		const subject = { kind: "channel", channel: CHANNEL } as const;

		void store.setMuted(subject, true);
		void store.setMuted(subject, false);
		await store.setMuted(subject, true);
		await store.settled();
		expect(memory.records()).toHaveLength(1);
		expect(store.isMuted(subject)).toBe(true);
	});

	it("takes mutes from another session while a settings write is in flight", () => {
		const memory = createMemoryPreferenceBackend();
		const put = deferred<Preferences>();

		const store = create({
			...memory.backend,
			putSettings: () => put.promise,
		});

		const subject = { kind: "actor", did: SPACE } as const;

		void store.setNotificationLevel("nothing");

		store.adopt(
			prefs({
				notificationLevel: "all",
				mutes: [{ subject, createdAt: "2026-10-01T00:00:00.000Z" as never }],
			}),
		);

		expect(store.isMuted(subject)).toBe(true);
		expect(store.notificationLevel()).toBe("nothing");
	});

	it("keeps a local mute while its own write is in flight", () => {
		const memory = createMemoryPreferenceBackend();
		const put = deferred<Preferences>();

		const store = create({
			...memory.backend,
			putMutes: () => put.promise,
		});

		const subject = { kind: "actor", did: SPACE } as const;

		void store.setMuted(subject, true);
		store.adopt(prefs());

		expect(store.isMuted(subject)).toBe(true);
	});

	it("reports loaded once the first refresh settles", async () => {
		const load = deferred<Preferences>();

		const store = create({
			...createMemoryPreferenceBackend().backend,
			load: () => load.promise,
		});

		const refreshing = store.refresh();

		expect(store.loaded()).toBe(false);

		load.reject(new Error("offline"));
		await refreshing;
		expect(store.loaded()).toBe(true);
	});
});

describe("left threads", () => {
	it("marks a thread as left and pushes the whole list", async () => {
		const memory = createMemoryPreferenceBackend();
		const putLeftThreads = vi.spyOn(memory.backend, "putLeftThreads");
		const store = create(memory.backend);

		const before = Date.now();
		const saving = store.setLeft(THREAD, true);

		expect(store.leftAt(THREAD)).toBeGreaterThanOrEqual(before);
		expect(store.leftAt(CHANNEL)).toBeUndefined();
		await saving;

		expect(putLeftThreads).toHaveBeenCalledOnce();

		expect(memory.state().leftThreads.map((entry) => entry.thread)).toEqual([
			THREAD,
		]);
	});

	it("clears the mark and skips the push when the thread was never left", async () => {
		const memory = createMemoryPreferenceBackend();
		const putLeftThreads = vi.spyOn(memory.backend, "putLeftThreads");
		const store = create(memory.backend);

		await store.setLeft(THREAD, false);
		expect(putLeftThreads).not.toHaveBeenCalled();

		await store.setLeft(THREAD, true);
		await store.setLeft(THREAD, false);
		expect(store.leftAt(THREAD)).toBeUndefined();
		expect(memory.state().leftThreads).toEqual([]);
		expect(putLeftThreads).toHaveBeenCalledTimes(2);
	});

	it("reloads the server state after a refused push", async () => {
		const store = create({
			...createMemoryPreferenceBackend().backend,
			putLeftThreads: async () => {
				throw new ColibriError({ code: "Unexpected" });
			},
		});

		await store.setLeft(THREAD, true);
		expect(store.leftAt(THREAD)).toBeUndefined();
	});

	it("reads left threads from the wire and drops malformed entries", () => {
		const leftAt = "2026-10-20T10:00:00.000Z";

		const malformed = {
			leftThreads: [
				{ thread: THREAD, leftAt },
				{ thread: CHANNEL, leftAt: "yesterday" },
				{ leftAt },
			],
		};

		const decoded = fromWire(malformed as Parameters<typeof fromWire>[0]);

		expect(decoded.leftThreads).toEqual([{ thread: THREAD, leftAt }]);
		expect(fromWire({}).leftThreads).toEqual([]);
	});
});

describe("blocks", () => {
	const createAs = (backend: PreferenceBackend) => {
		return createPreferenceStore({
			backend,
			controls: DEFAULT_REMOTE_CONTROLS,
			self: VIEWER as Did,
			snapshotKey: KEY,
		});
	};

	it("round trips a block through a record and the full list", async () => {
		const memory = createMemoryPreferenceBackend({
			blocks: [
				{ subject: SPACE, createdAt: "2026-10-01T00:00:00.000Z" as never },
			],
		});

		const putBlocks = vi.spyOn(memory.backend, "putBlocks");
		const createBlock = vi.spyOn(memory.backend, "createBlock");
		const deleteBlock = vi.spyOn(memory.backend, "deleteBlock");
		const store = createAs(memory.backend);

		await store.refresh();

		const saving = store.setBlocked(OTHER, true);

		expect(store.isBlocked(OTHER)).toBe(true);
		await saving;

		expect(createBlock).toHaveBeenCalledOnce();

		expect(putBlocks.mock.lastCall?.[0].map((block) => block.subject)).toEqual([
			SPACE,
			OTHER,
		]);

		const rkey = createBlock.mock.lastCall?.[0];

		await store.setBlocked(OTHER, false);

		expect(store.isBlocked(OTHER)).toBe(false);
		expect(deleteBlock).toHaveBeenCalledWith(rkey);

		expect(memory.blockRecords().map((record) => record.subject)).toEqual([
			SPACE,
		]);

		await store.setBlocked(SPACE, false);

		expect(deleteBlock).toHaveBeenLastCalledWith("seed0");
		expect(memory.state().blocks).toEqual([]);
		expect(store.blocks()).toEqual([]);
	});

	it("never blocks the viewer and skips a block that is already set", async () => {
		const memory = createMemoryPreferenceBackend();
		const putBlocks = vi.spyOn(memory.backend, "putBlocks");
		const store = createAs(memory.backend);

		await store.setBlocked(VIEWER as Did, true);
		expect(store.isBlocked(VIEWER)).toBe(false);

		await store.setBlocked(OTHER, true);
		await store.setBlocked(OTHER, true);

		expect(putBlocks).toHaveBeenCalledOnce();
		expect(memory.blockRecords()).toHaveLength(1);
	});

	it("keeps blocks in the snapshot", async () => {
		const store = createAs(createMemoryPreferenceBackend().backend);

		await store.setBlocked(OTHER, true);

		expect(
			createAs(createMemoryPreferenceBackend().backend).isBlocked(OTHER),
		).toBe(true);
	});

	it("reloads the server state after a refused push", async () => {
		const store = createAs({
			...createMemoryPreferenceBackend().backend,
			putBlocks: async () => {
				throw new ColibriError({ code: "Unexpected" });
			},
		});

		expect(await store.setBlocked(OTHER, true)).toBe(false);
		expect(store.isBlocked(OTHER)).toBe(false);
	});

	it("reads blocks from the wire and drops malformed or repeated entries", () => {
		const createdAt = "2026-10-20T10:00:00.000Z";

		const decoded = fromWire({
			blocks: [
				{ subject: OTHER, createdAt },
				{ subject: OTHER, createdAt },
				{ subject: "someone", createdAt },
				{ createdAt },
				{ subject: SPACE },
			],
		} as Parameters<typeof fromWire>[0]);

		expect(decoded.blocks).toEqual([
			{ subject: OTHER, createdAt },
			{ subject: SPACE, createdAt: new Date(0).toISOString() },
		]);

		expect(fromWire({}).blocks).toEqual([]);
	});
});

describe("client preferences", () => {
	it("resolves defaults and maps controls onto the synced record", async () => {
		const memory = createMemoryPreferenceBackend();
		const putSettings = vi.spyOn(memory.backend, "putSettings");
		const store = create(memory.backend);

		expect(store.client()).toMatchObject({
			theme: "system",
			warnOnExternalLinks: true,
			quietLargeSpaces: true,
			blueskyClient: undefined,
			recordExplorer: "pdsls",
			voiceView: { showOwnCamera: true },
		});

		await store.setControls({
			swipeLeftAction: "reply",
			confirmVoiceJoin: true,
		});

		await store.setClient({ voiceView: { showOwnCamera: false } });

		expect(memory.state().client).toEqual({
			controls: { swipeLeftAction: "reply" },
			voiceView: { confirmJoin: true, showOwnCamera: false },
		});

		expect(store.controls()).toMatchObject({
			swipeLeftAction: "reply",
			confirmVoiceJoin: true,
		});

		expect(putSettings.mock.lastCall?.[1]).toEqual({
			client: memory.state().client,
		});
	});

	it("keeps the chosen record explorer", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		await store.setClient({ recordExplorer: "atprotoAt" });
		expect(store.client().recordExplorer).toBe("atprotoAt");
		expect(memory.state().client).toEqual({ recordExplorer: "atprotoAt" });
	});

	it("sends error reports until the user turns them off", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		expect(store.client().errorReports).toBe(true);

		await store.setClient({ errorReports: false });

		expect(store.client().errorReports).toBe(false);
		expect(memory.state().client).toEqual({ errorReports: false });
	});

	it("keeps the Unicode reaction under a custom one and clears the custom one on a Unicode pick", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);
		const uri = "at://did:plc:viewer/social.colibri.beta.emoji/3lkemoji1";

		await store.setClient(doubleTapReactionChange("🔥"));
		await store.setClient(doubleTapReactionChange(":kek:", uri));

		expect(store.controls().doubleTapReactionEmoji).toBe("🔥");
		expect(store.controls().doubleTapReactionCustomEmoji).toBe(uri);

		await store.setClient(doubleTapReactionChange("🎉"));

		expect(store.controls().doubleTapReactionEmoji).toBe("🎉");
		expect(store.controls().doubleTapReactionCustomEmoji).toBeUndefined();
	});

	it("ignores a custom reaction that isn't an AT URI", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		await store.setClient(doubleTapReactionChange(":kek:", "kek"));

		expect(store.controls().doubleTapReactionEmoji).toBe(
			DEFAULT_REMOTE_CONTROLS.doubleTapReactionEmoji,
		);

		expect(store.controls().doubleTapReactionCustomEmoji).toBeUndefined();
	});

	it("falls back for values this client does not know", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		store.adopt(
			prefs({
				client: {
					theme: "sepia",
					blueskyClient: "elsewhere",
					recordExplorer: "explorer.example",
					controls: { doubleTapAction: "wave" },
				},
			}),
		);

		expect(store.client().theme).toBe("system");
		expect(store.client().blueskyClient).toBeUndefined();
		expect(store.client().recordExplorer).toBe("pdsls");
		expect(store.controls().doubleTapAction).toBe("react");
	});

	it("opens the inbox as a popover unless the synced record says modal", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		expect(store.client().inboxPresentation).toBe("popover");

		await store.setClient({ inboxPresentation: "modal" });
		expect(store.client().inboxPresentation).toBe("modal");
		expect(memory.state().client).toEqual({ inboxPresentation: "modal" });

		store.adopt(prefs({ client: { inboxPresentation: "sheet" } }));
		expect(store.client().inboxPresentation).toBe("popover");
	});

	it("keeps GIFs playing unless the synced record sets a loop limit", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		expect(store.client().gifLoopLimit).toBeUndefined();

		await store.setClient({ gifLoopLimit: 3 });
		expect(store.client().gifLoopLimit).toBe(3);
		expect(memory.state().client).toEqual({ gifLoopLimit: 3 });

		store.adopt(prefs({ client: { gifLoopLimit: 4 } }));
		expect(store.client().gifLoopLimit).toBeUndefined();
	});

	it("autoplays GIFs unless turned off", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		expect(store.client().autoplayGifs).toBe(true);

		await store.setClient({ autoplayGifs: false });
		expect(store.client().autoplayGifs).toBe(false);
		expect(memory.state().client).toEqual({ autoplayGifs: false });
	});

	it("plays the ping at half volume and other sounds at full volume by default", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		expect(store.client().soundVolumes).toEqual({
			ping: 50,
			presence: 100,
			mic: 100,
			video: 100,
		});
	});

	it("saves one sound group without touching the others", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		await store.setClient({ soundVolumes: { mic: 35 } });
		await store.setClient({ soundVolumes: { ping: 80 } });

		expect(store.client().soundVolumes).toEqual({
			ping: 80,
			presence: 100,
			mic: 35,
			video: 100,
		});

		expect(memory.state().client).toEqual({
			soundVolumes: { mic: 35, ping: 80 },
		});
	});

	it("seeds call sound groups from the old single volume, never the ping", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		store.adopt(
			prefs({ client: { soundVolume: 30, soundVolumes: { mic: 70 } } }),
		);

		expect(store.client().soundVolumes).toEqual({
			ping: 50,
			presence: 30,
			mic: 70,
			video: 30,
		});
	});

	it("clamps sound volumes to 0 through 100", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		store.adopt(
			prefs({
				client: {
					soundVolume: 140,
					soundVolumes: { ping: -5, presence: 42.6, video: Number.NaN },
				},
			}),
		);

		expect(store.client().soundVolumes).toEqual({
			ping: 0,
			presence: 43,
			mic: 100,
			video: 100,
		});
	});
});

describe("composer state", () => {
	it("batches quick changes into one write and skips echoes meanwhile", async () => {
		const memory = createMemoryPreferenceBackend();
		const putSettings = vi.spyOn(memory.backend, "putSettings");
		const store = create(memory.backend);

		store.recordEmoji("🦜");
		store.recordEmoji("🦜");
		store.setSkinTone(3);
		store.recordGif(GIF);
		store.adopt(prefs());
		expect(store.composer().skinTone).toBe(3);
		expect(putSettings).not.toHaveBeenCalled();

		await store.settled();
		expect(putSettings).toHaveBeenCalledOnce();

		expect(memory.state().composer).toMatchObject({
			emojiUsage: { "🦜": { count: 2 } },
			skinTone: 3,
			recentGifs: [GIF],
		});
	});

	it("writes after the delay without being asked", async () => {
		const memory = createMemoryPreferenceBackend();
		const putSettings = vi.spyOn(memory.backend, "putSettings");
		const store = create(memory.backend);

		store.recordEmoji("🦜");
		await vi.waitFor(() => expect(putSettings).toHaveBeenCalledOnce());
	});

	it("merges emoji usage from another device while a write is pending", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		store.recordEmoji("🦜");

		store.adopt(
			prefs({
				composer: {
					...DEFAULT_PREFERENCES.composer,
					emojiUsage: { "🔥": { count: 4, lastUsed: 1_000 } },
				},
			}),
		);

		expect(Object.keys(store.composer().emojiUsage).sort()).toEqual([
			"🔥",
			"🦜",
		]);

		await store.settled();

		expect(memory.state().composer.emojiUsage).toMatchObject({
			"🔥": { count: 4, lastUsed: 1_000 },
			"🦜": { count: 1 },
		});
	});

	it("merges the stored usage before writing so devices keep each other's counts", async () => {
		const memory = createMemoryPreferenceBackend({
			composer: {
				...DEFAULT_PREFERENCES.composer,
				emojiUsage: {
					"🦜": { count: 7, lastUsed: 2_000 },
					"🎉": { count: 2, lastUsed: 3_000 },
				},
			},
		});

		const store = create(memory.backend);

		store.recordEmoji("🦜");
		await store.settled();
		expect(memory.state().composer.emojiUsage["🦜"]?.count).toBe(7);

		expect(memory.state().composer.emojiUsage["🎉"]).toEqual({
			count: 2,
			lastUsed: 3_000,
		});

		expect(store.composer().emojiUsage["🎉"]?.count).toBe(2);
	});

	it("keeps local usage when a settled write echoes an older state", () => {
		const store = create(createMemoryPreferenceBackend().backend);

		store.adopt(
			prefs({
				composer: {
					...DEFAULT_PREFERENCES.composer,
					emojiUsage: { "🦜": { count: 3, lastUsed: 5_000 } },
				},
			}),
		);

		store.adopt(
			prefs({
				composer: {
					...DEFAULT_PREFERENCES.composer,
					skinTone: 2,
					emojiUsage: { "🦜": { count: 1, lastUsed: 4_000 } },
				},
			}),
		);

		expect(store.composer().skinTone).toBe(2);

		expect(store.composer().emojiUsage["🦜"]).toEqual({
			count: 3,
			lastUsed: 5_000,
		});
	});

	it("keeps recent GIFs unique and newest first", () => {
		const store = create(createMemoryPreferenceBackend().backend);
		const other = { ...GIF, id: "gif-2" };

		store.recordGif(GIF);
		store.recordGif(other);
		store.recordGif(GIF);

		expect(store.composer().recentGifs.map((gif) => gif.id)).toEqual([
			"gif-1",
			"gif-2",
		]);
	});
});

describe("Space notification levels", () => {
	it("sets and clears a level for one Space", async () => {
		const memory = createMemoryPreferenceBackend();
		const putSpaceLevel = vi.spyOn(memory.backend, "putSpaceLevel");
		const store = create(memory.backend);

		await store.setSpaceLevel(SPACE, "nothing");
		expect(store.spaceLevel(SPACE)).toBe("nothing");
		expect(memory.state().spaceLevels).toEqual({ [SPACE]: "nothing" });

		await store.setSpaceLevel(SPACE, undefined);
		expect(store.spaceLevel(SPACE)).toBeUndefined();

		expect(putSpaceLevel.mock.calls).toEqual([
			[SPACE, "nothing"],
			[SPACE, undefined],
		]);
	});

	it("reloads after a refused level", async () => {
		const store = create({
			...createMemoryPreferenceBackend().backend,
			putSpaceLevel: async () => {
				throw new ColibriError({ code: "Unexpected" });
			},
		});

		expect(await store.setSpaceLevel(SPACE, "nothing")).toBe(false);
		expect(store.spaceLevel(SPACE)).toBeUndefined();
	});
});

describe("hidden messages", () => {
	it("follows the global setting until a Space overrides it", async () => {
		const memory = createMemoryPreferenceBackend();
		const putSpaceModeration = vi.spyOn(memory.backend, "putSpaceModeration");
		const store = create(memory.backend);

		expect(store.hidesModerated(SPACE)).toBe(false);
		await store.setClient({ hideModeratedMessages: true });
		expect(store.hidesModerated(SPACE)).toBe(true);

		await store.setSpaceModeration(SPACE, false);
		expect(store.hidesModerated(SPACE)).toBe(false);
		expect(store.hidesModerated(OTHER)).toBe(true);
		expect(memory.state().spaceModeration).toEqual({ [SPACE]: false });

		await store.setSpaceModeration(SPACE, undefined);
		expect(store.spaceModeration(SPACE)).toBeUndefined();
		expect(store.hidesModerated(SPACE)).toBe(true);

		expect(putSpaceModeration.mock.calls).toEqual([
			[SPACE, false],
			[SPACE, undefined],
		]);
	});

	it("reads Space overrides and the global flag from the wire", () => {
		const decoded = fromWire({
			clientPreferences: { hideModeratedMessages: true },
			spaceModerations: [
				{ community: SPACE, hideModeratedMessages: false },
				{ community: OTHER, hideModeratedMessages: "yes" as never },
			],
		});

		expect(decoded.client.hideModeratedMessages).toBe(true);
		expect(decoded.spaceModeration).toEqual({ [SPACE]: false });
	});

	it("reloads after a refused Space override", async () => {
		const store = create({
			...createMemoryPreferenceBackend().backend,
			putSpaceModeration: async () => {
				throw new ColibriError({ code: "Unexpected" });
			},
		});

		expect(await store.setSpaceModeration(SPACE, true)).toBe(false);
		expect(store.spaceModeration(SPACE)).toBeUndefined();
	});
});

describe("listening source", () => {
	it("shows every listening app until one is picked", async () => {
		const memory = createMemoryPreferenceBackend();
		const store = create(memory.backend);

		expect(store.listeningSource()).toBe("all");
		await store.setListeningSource("atradio.fm");
		expect(store.listeningSource()).toBe("atradio.fm");
		expect(memory.state().listeningSource).toBe("atradio.fm");
	});

	it("reads a known app from the wire and ignores anything else", () => {
		expect(fromWire({ listeningSource: "teal.fm" }).listeningSource).toBe(
			"teal.fm",
		);

		expect(fromWire({ listeningSource: "spotify.com" }).listeningSource).toBe(
			"all",
		);

		expect(fromWire({}).listeningSource).toBe("all");
	});
});

describe("orderCommunities", () => {
	const did = (name: string) => {
		return `did:plc:${name}` as Did;
	};

	const view = (name: string) => {
		return { did: did(name) } as CommunityView;
	};

	const dids = (list: CommunityView[] | undefined) => {
		return list?.map((entry) => entry.did);
	};

	it("puts Spaces missing from the order first, newest first, then the ordered ones", () => {
		const list = [view("a"), view("b"), view("c"), view("d")];

		expect(
			dids(orderCommunities(list, [did("c"), did("zz"), did("a")])),
		).toEqual([did("d"), did("b"), did("c"), did("a")]);
	});

	it("puts a Space appended after a refresh at the top of an ordered rail", () => {
		const order = [did("b"), did("a")];
		const list = [view("a"), view("b"), view("new")];

		expect(dids(orderCommunities(list, order))).toEqual([
			did("new"),
			did("b"),
			did("a"),
		]);
	});

	it("shows the newest Space first without an order", () => {
		const list = [view("a"), view("b")];

		expect(dids(orderCommunities(list, []))).toEqual([did("b"), did("a")]);
	});

	it("leaves the order and the input list untouched", () => {
		const order = [did("a")];
		const list = [view("a"), view("b")];

		orderCommunities(list, order);
		expect(order).toEqual([did("a")]);
		expect(dids(list)).toEqual([did("a"), did("b")]);
	});
});

describe("emoji usage", () => {
	const DAY = 24 * 60 * 60 * 1000;
	const now = 100 * DAY;

	it("keeps the highest count and the latest use per emoji", () => {
		expect(
			mergeEmojiUsage(
				{
					"🦜": { count: 5, lastUsed: 10 },
					"🔥": { count: 1, lastUsed: 40 },
				},
				{
					"🦜": { count: 3, lastUsed: 30 },
					"🎉": { count: 2, lastUsed: 20 },
				},
			),
		).toEqual({
			"🦜": { count: 5, lastUsed: 30 },
			"🔥": { count: 1, lastUsed: 40 },
			"🎉": { count: 2, lastUsed: 20 },
		});
	});

	it("prunes by count decayed with age", () => {
		expect(
			Object.keys(
				pruneEmojiUsage(
					{
						"🦜": { count: 30, lastUsed: now - 70 * DAY },
						"🔥": { count: 2, lastUsed: now - DAY },
						"🎉": { count: 1, lastUsed: now },
					},
					2,
					now,
				),
			),
		).toEqual(["🔥", "🎉"]);
	});
});
