import type { ServerFrame } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import { toLiveEvents } from "./frames/index.js";

const COMMUNITY = "did:plc:colibrihqspace2a4b6c8d";
const ALICE = "did:plc:alice";
const BOB = "did:plc:bob";
const GENERAL = `at://${COMMUNITY}/space/social.colibri.beta.channel.text/general`;
const THREAD = `at://${COMMUNITY}/space/social.colibri.beta.channel.thread/t1`;
const PACK = "at://did:plc:packowner/social.colibri.beta.emoji.pack/p1";
const PREFIX = "social.colibri.beta.sync.defs#";

const frame = (name: string, body: Record<string, unknown>) => {
	return { $type: `${PREFIX}${name}`, ...body } as unknown as ServerFrame;
};

const message = { rkey: "3kmsg", text: "hi", author: { did: ALICE } };

describe("toLiveEvents", () => {
	it("maps message creates and updates with their view", () => {
		expect(
			toLiveEvents(
				frame("messageEvent", { event: "create", channel: GENERAL, message }),
			),
		).toEqual([
			{
				$type: "messageEvent",
				event: "create",
				channel: GENERAL,
				message,
				rkey: "3kmsg",
			},
		]);
	});

	it("marks messages a bridge imported from earlier history", () => {
		expect(
			toLiveEvents(
				frame("messageEvent", {
					event: "create",
					channel: GENERAL,
					message,
					imported: true,
				}),
			),
		).toEqual([
			{
				$type: "messageEvent",
				event: "create",
				channel: GENERAL,
				message,
				rkey: "3kmsg",
				imported: true,
			},
		]);
	});

	it("reports the range of messages a bridge imported", () => {
		const range = { channel: GENERAL, oldest: "3kaaa", newest: "3kzzz" };

		expect(toLiveEvents(frame("historyEvent", range))).toEqual([
			{ $type: "historyEvent", ...range },
		]);
	});

	it("takes the record key of a deleted message from its subject", () => {
		expect(
			toLiveEvents(
				frame("messageEvent", {
					event: "delete",
					channel: GENERAL,
					subject: { did: ALICE, rkey: "3kgone" },
				}),
			),
		).toEqual([
			{
				$type: "messageEvent",
				event: "delete",
				channel: GENERAL,
				rkey: "3kgone",
			},
		]);
	});

	it("drops message frames it cannot act on", () => {
		expect(
			toLiveEvents(
				frame("messageEvent", { event: "create", channel: GENERAL }),
			),
		).toEqual([]);

		expect(
			toLiveEvents(
				frame("messageEvent", { event: "delete", channel: GENERAL }),
			),
		).toEqual([]);

		expect(
			toLiveEvents(
				frame("messageEvent", { event: "pin", channel: GENERAL, message }),
			),
		).toEqual([]);
	});

	it("maps a moved label to the record keys that left the space", () => {
		const subject = {
			did: ALICE,
			collection: "social.colibri.beta.message",
			rkey: "3kmoved",
		};

		expect(
			toLiveEvents(
				frame("labelEvent", {
					event: "create",
					space: GENERAL,
					subject,
					val: "moved",
					src: COMMUNITY,
				}),
			),
		).toEqual([
			{ $type: "messagesMovedEvent", space: GENERAL, rkeys: ["3kmoved"] },
		]);

		expect(
			toLiveEvents(
				frame("labelEvent", {
					event: "negate",
					space: GENERAL,
					subject,
					val: "moved",
					src: COMMUNITY,
				}),
			),
		).toEqual([]);

		expect(
			toLiveEvents(
				frame("labelEvent", {
					event: "create",
					space: GENERAL,
					subject,
					val: "hidden",
					src: COMMUNITY,
				}),
			),
		).toEqual([
			{
				$type: "messageLabelEvent",
				event: "create",
				space: GENERAL,
				subject: { did: subject.did, rkey: subject.rkey },
				val: "hidden",
				src: COMMUNITY,
			},
		]);
	});

	it("maps a thread delete without a view to its space", () => {
		expect(
			toLiveEvents(
				frame("threadEvent", {
					event: "delete",
					community: COMMUNITY,
					space: THREAD,
					channel: GENERAL,
				}),
			),
		).toEqual([
			{ $type: "threadRemovedEvent", space: THREAD, channel: GENERAL },
		]);
	});

	it("maps reactions to the target record key", () => {
		expect(
			toLiveEvents(
				frame("reactionEvent", {
					event: "delete",
					channel: GENERAL,
					target: { did: ALICE, rkey: "3kmsg" },
					emoji: "👍",
					actor: ALICE,
				}),
			),
		).toEqual([
			{
				$type: "reactionEvent",
				event: "delete",
				channel: GENERAL,
				target: { did: ALICE, rkey: "3kmsg" },
				emoji: "👍",
				actor: ALICE,
			},
		]);
	});

	it("keeps the bridged reactor on a reaction a bridge wrote", () => {
		const bridged = {
			registration: "3mbridgereg22",
			platform: "discord",
			remoteId: "1",
			name: "ada",
		};

		const [event] = toLiveEvents(
			frame("reactionEvent", {
				event: "create",
				channel: GENERAL,
				target: { did: ALICE, rkey: "3kmsg" },
				emoji: "👍",
				actor: ALICE,
				bridged,
			}),
		);

		expect(event).toMatchObject({ bridged });
	});

	it("prefers a reaction's record uri over its target reference", () => {
		const [event] = toLiveEvents(
			frame("reactionEvent", {
				event: "create",
				channel: GENERAL,
				target: { did: ALICE, rkey: "3kold" },
				uri: `${GENERAL}/${BOB}/social.colibri.beta.message/3kmsg`,
				emoji: "👍",
				actor: ALICE,
			}),
		);

		expect(event).toMatchObject({ target: { did: BOB, rkey: "3kmsg" } });
	});

	it("keeps the target reference when the reaction uri points elsewhere", () => {
		const [event] = toLiveEvents(
			frame("reactionEvent", {
				event: "create",
				channel: GENERAL,
				target: { did: ALICE, rkey: "3kmsg" },
				uri: `at://${ALICE}/space/social.colibri.beta.channel.text/3kother/${BOB}/social.colibri.beta.message/3kelse`,
				emoji: "👍",
				actor: ALICE,
			}),
		);

		expect(event).toMatchObject({ target: { did: ALICE, rkey: "3kmsg" } });
	});

	it("maps speaking voice frames to voice activity", () => {
		expect(
			toLiveEvents(
				frame("voiceEvent", {
					event: "speaking",
					channel: GENERAL,
					did: ALICE,
					speaking: true,
				}),
			),
		).toEqual([{ $type: "voiceActivityEvent", did: ALICE, speaking: true }]);
	});

	it("maps a leave to a cleared voice state and stops speaking", () => {
		expect(
			toLiveEvents(
				frame("voiceEvent", { event: "leave", channel: GENERAL, did: ALICE }),
			),
		).toEqual([
			{ $type: "voiceStateEvent", did: ALICE, channel: GENERAL },
			{ $type: "voiceActivityEvent", did: ALICE, speaking: false },
		]);
	});

	it("maps join and update frames to the voice state they carry", () => {
		const voice = {
			channel: GENERAL,
			muted: true,
			deafened: false,
			serverMuted: false,
			serverDeafened: false,
			screen: true,
		};

		expect(
			toLiveEvents(
				frame("voiceEvent", {
					event: "join",
					channel: GENERAL,
					did: ALICE,
					voice,
				}),
			),
		).toEqual([
			{ $type: "voiceStateEvent", did: ALICE, channel: GENERAL, voice },
		]);

		expect(
			toLiveEvents(
				frame("voiceEvent", {
					event: "update",
					channel: GENERAL,
					did: ALICE,
					voice,
				}),
			),
		).toEqual([
			{ $type: "voiceStateEvent", did: ALICE, channel: GENERAL, voice },
		]);
	});

	it("falls back to the frame's channel when a join carries no voice state", () => {
		expect(
			toLiveEvents(
				frame("voiceEvent", { event: "join", channel: GENERAL, did: ALICE }),
			),
		).toEqual([
			{
				$type: "voiceStateEvent",
				did: ALICE,
				channel: GENERAL,
				voice: { channel: GENERAL },
			},
		]);
	});

	it("keeps seen frames only when they name a channel and a time", () => {
		expect(
			toLiveEvents(
				frame("seenEvent", {
					unread: 0,
					channel: GENERAL,
					seenAt: "2026-10-14T12:00:00.000Z",
				}),
			),
		).toEqual([
			{
				$type: "seenEvent",
				channel: GENERAL,
				unread: 0,
				seenAt: "2026-10-14T12:00:00.000Z",
			},
		]);

		expect(toLiveEvents(frame("seenEvent", { unread: 3 }))).toEqual([]);
	});

	it("treats thread activity as an update", () => {
		const thread = { space: GENERAL, name: "Plans" };

		expect(
			toLiveEvents(
				frame("threadEvent", {
					event: "activity",
					community: COMMUNITY,
					thread,
				}),
			),
		).toEqual([{ $type: "threadEvent", event: "update", thread }]);
	});

	it("maps structure changes and key-only deletes", () => {
		const channel = { space: GENERAL, name: "general" };

		expect(
			toLiveEvents(
				frame("channelEvent", {
					event: "update",
					community: COMMUNITY,
					channel,
				}),
			),
		).toEqual([
			{ $type: "channelEvent", event: "update", community: COMMUNITY, channel },
		]);

		expect(
			toLiveEvents(
				frame("channelEvent", {
					event: "delete",
					community: COMMUNITY,
					space: GENERAL,
				}),
			),
		).toEqual([
			{ $type: "channelRemovedEvent", community: COMMUNITY, channel: GENERAL },
		]);

		expect(
			toLiveEvents(
				frame("roleEvent", {
					event: "delete",
					community: COMMUNITY,
					rkey: "r1",
				}),
			),
		).toEqual([
			{ $type: "roleRemovedEvent", community: COMMUNITY, rkey: "r1" },
			{ $type: "layoutInvalidatedEvent", community: COMMUNITY },
		]);

		expect(
			toLiveEvents(
				frame("categoryEvent", {
					event: "delete",
					community: COMMUNITY,
					rkey: "c1",
				}),
			),
		).toEqual([
			{ $type: "categoryRemovedEvent", community: COMMUNITY, rkey: "c1" },
		]);

		expect(
			toLiveEvents(
				frame("communityEvent", { event: "delete", community: COMMUNITY }),
			),
		).toEqual([{ $type: "communityRemovedEvent", community: COMMUNITY }]);

		expect(
			toLiveEvents(
				frame("channelEvent", { event: "delete", community: COMMUNITY }),
			),
		).toEqual([]);
	});

	it("turns key-only channel and category changes into a layout refetch", () => {
		for (const event of ["create", "update"]) {
			expect(
				toLiveEvents(
					frame("channelEvent", {
						event,
						community: COMMUNITY,
						space: GENERAL,
					}),
				),
			).toEqual([{ $type: "layoutInvalidatedEvent", community: COMMUNITY }]);

			expect(
				toLiveEvents(
					frame("categoryEvent", { event, community: COMMUNITY, rkey: "c1" }),
				),
			).toEqual([{ $type: "layoutInvalidatedEvent", community: COMMUNITY }]);
		}
	});

	it("refetches roles and the layout for a key-only role change", () => {
		for (const event of ["create", "update"]) {
			expect(
				toLiveEvents(
					frame("roleEvent", { event, community: COMMUNITY, rkey: "r1" }),
				),
			).toEqual([
				{ $type: "rolesInvalidatedEvent", community: COMMUNITY },
				{ $type: "layoutInvalidatedEvent", community: COMMUNITY },
			]);
		}
	});

	it("refetches the Space and its layout for a key-only Space update", () => {
		expect(
			toLiveEvents(
				frame("communityEvent", { event: "update", community: COMMUNITY }),
			),
		).toEqual([
			{ $type: "communityInvalidatedEvent", community: COMMUNITY },
			{ $type: "layoutInvalidatedEvent", community: COMMUNITY },
		]);
	});

	it("drops key-only structure frames with an unknown event", () => {
		expect(
			toLiveEvents(
				frame("channelEvent", {
					event: "rename",
					community: COMMUNITY,
					space: GENERAL,
				}),
			),
		).toEqual([]);

		expect(
			toLiveEvents(
				frame("communityEvent", { event: "rename", community: COMMUNITY }),
			),
		).toEqual([]);
	});

	it("adds a created Space from its view", () => {
		const view = {
			did: COMMUNITY,
			name: "Night Owls",
			viewer: { isMember: true },
		};

		expect(
			toLiveEvents(
				frame("communityEvent", {
					event: "create",
					community: COMMUNITY,
					view,
				}),
			),
		).toEqual([{ $type: "communityEvent", event: "create", community: view }]);
	});

	it("drops a created Space that arrives without its view", () => {
		expect(
			toLiveEvents(
				frame("communityEvent", { event: "create", community: COMMUNITY }),
			),
		).toEqual([]);
	});

	it("maps member updates to the full member view", () => {
		const member = {
			actor: {
				did: ALICE,
				handle: "alice.test",
				displayName: "Alice",
				pronouns: "she/her",
				avatar: "https://example.test/avatar",
				banner: "https://example.test/banner",
			},
			roles: ["mod"],
			joinedAt: "x",
			nickname: "Al",
		};

		expect(
			toLiveEvents(
				frame("memberEvent", {
					event: "update",
					community: COMMUNITY,
					member,
				}),
			),
		).toEqual([{ $type: "memberUpdateEvent", community: COMMUNITY, member }]);

		expect(
			toLiveEvents(
				frame("memberEvent", { event: "join", community: COMMUNITY }),
			),
		).toEqual([]);
	});

	it("maps member joins with their view", () => {
		const member = { actor: { did: ALICE }, roles: [], joinedAt: "x" };

		expect(
			toLiveEvents(
				frame("memberEvent", { event: "join", community: COMMUNITY, member }),
			),
		).toEqual([{ $type: "memberJoinEvent", community: COMMUNITY, member }]);
	});

	it("maps member leaves to their subject", () => {
		expect(
			toLiveEvents(
				frame("memberEvent", {
					event: "leave",
					community: COMMUNITY,
					subject: ALICE,
				}),
			),
		).toEqual([
			{ $type: "memberLeaveEvent", community: COMMUNITY, subject: ALICE },
		]);

		expect(
			toLiveEvents(
				frame("memberEvent", { event: "leave", community: COMMUNITY }),
			),
		).toEqual([]);
	});

	it("maps moderation log entries", () => {
		const entry = {
			rkey: "3kmod",
			action: "ban",
			subject: { did: ALICE },
			createdBy: BOB,
			createdAt: "x",
		};

		expect(
			toLiveEvents(frame("moderationEvent", { community: COMMUNITY, entry })),
		).toEqual([{ $type: "moderationEvent", community: COMMUNITY, entry }]);
	});

	it("turns application changes into an access refresh", () => {
		expect(
			toLiveEvents(
				frame("applicationEvent", {
					event: "create",
					community: COMMUNITY,
					subject: ALICE,
				}),
			),
		).toEqual([
			{ $type: "accessEvent", community: COMMUNITY, kind: "applications" },
		]);
	});

	it("decodes bridge room and history reports", () => {
		expect(
			toLiveEvents(
				frame("bridgeUpdateEvent", {
					event: "rooms",
					community: COMMUNITY,
					registration: "3lbridge2a4b6",
				}),
			),
		).toEqual([
			{
				$type: "bridgeUpdateEvent",
				event: "rooms",
				community: COMMUNITY,
				registration: "3lbridge2a4b6",
			},
		]);

		expect(
			toLiveEvents(
				frame("bridgeUpdateEvent", {
					event: "backfill",
					community: COMMUNITY,
					registration: "3lbridge2a4b6",
					channel: GENERAL,
				}),
			),
		).toEqual([
			{
				$type: "bridgeUpdateEvent",
				event: "backfill",
				community: COMMUNITY,
				registration: "3lbridge2a4b6",
				channel: GENERAL,
			},
		]);

		expect(
			toLiveEvents(
				frame("bridgeUpdateEvent", {
					event: "renamed",
					community: COMMUNITY,
					registration: "3lbridge2a4b6",
				}),
			),
		).toEqual([]);
	});

	it("refreshes the invite list when an invitation changes", () => {
		expect(
			toLiveEvents(
				frame("invitationEvent", {
					event: "delete",
					community: COMMUNITY,
					code: "abc123",
				}),
			),
		).toEqual([
			{ $type: "accessEvent", community: COMMUNITY, kind: "invitations" },
		]);
	});

	it("replaces an emoji catalog, with images on the AppView", () => {
		const catalog = {
			owner: COMMUNITY,
			emojis: [
				{
					uri: `at://${COMMUNITY}/blue.moji.collection.item/wave`,
					provider: "blue.moji",
					owner: COMMUNITY,
					name: "wave",
					images: [{ cid: "bafkcid", format: "png", animated: false }],
					createdAt: "2026-10-18T00:00:00.000Z",
				},
			],
			packs: [],
		};

		const [event] = toLiveEvents(
			frame("emojiEvent", { owner: COMMUNITY, catalog }),
			{
				emojiBlobUrl: ({ did, cid }) => `https://appview.test/${did}/${cid}`,
			},
		);

		expect(event).toMatchObject({
			$type: "emojiEvent",
			catalog: {
				community: COMMUNITY,
				emojis: [
					{
						id: `at://${COMMUNITY}/blue.moji.collection.item/wave`,
						image: `https://appview.test/${COMMUNITY}/bafkcid`,
					},
				],
			},
		});
	});

	it("drops an emoji catalog when no blob locator is known", () => {
		expect(
			toLiveEvents(
				frame("emojiEvent", {
					owner: COMMUNITY,
					catalog: { owner: COMMUNITY, emojis: [], packs: [] },
				}),
			),
		).toEqual([]);
	});

	it("maps an emoji library frame to a library event", () => {
		const own = {
			owner: ALICE,
			emojis: [
				{
					uri: `at://${ALICE}/blue.moji.collection.item/mine`,
					provider: "blue.moji",
					owner: ALICE,
					name: "mine",
					images: [{ cid: "bafkcid", format: "png", animated: false }],
					createdAt: "2026-10-18T00:00:00.000Z",
				},
			],
			packs: [],
		};

		const [event] = toLiveEvents(
			frame("emojiLibraryEvent", { library: { own, follows: [] } }),
			{
				emojiBlobUrl: ({ did, cid }) => `https://appview.test/${did}/${cid}`,
			},
		);

		expect(event).toMatchObject({
			$type: "emojiLibraryEvent",
			library: {
				own: { emojis: [{ name: "mine" }] },
				follows: [],
			},
		});
	});

	it("ignores frames the app has no event for", () => {
		expect(toLiveEvents(frame("ack", {}))).toEqual([]);

		expect(
			toLiveEvents(frame("preferencesEvent", { preferences: {} })),
		).toEqual([]);
	});

	it("keeps the message a seen frame names", () => {
		expect(
			toLiveEvents(
				frame("seenEvent", {
					unread: 2,
					channel: GENERAL,
					seenAt: "2026-10-15T00:00:00.000Z",
					message: { did: ALICE, rkey: "3kmsg" },
				}),
			),
		).toEqual([
			{
				$type: "seenEvent",
				channel: GENERAL,
				message: { did: ALICE, rkey: "3kmsg" },
				unread: 2,
				seenAt: "2026-10-15T00:00:00.000Z",
			},
		]);
	});

	it("maps a read cursor frame to the community and its cursors", () => {
		expect(
			toLiveEvents(
				frame("readCursorEvent", {
					community: COMMUNITY,
					cursors: [{ channel: "general", cursor: "3kaaaaaaaaa7" }],
				}),
			),
		).toEqual([
			{
				$type: "readCursorEvent",
				community: COMMUNITY,
				cursors: [{ channel: "general", cursor: "3kaaaaaaaaa7" }],
			},
		]);
	});

	it("drops a read cursor frame with no cursors", () => {
		expect(
			toLiveEvents(
				frame("readCursorEvent", { community: COMMUNITY, cursors: [] }),
			),
		).toEqual([]);
	});

	it("maps a preferences frame to the preferences it carries", () => {
		const gif = {
			id: "g1",
			url: "https://media.example/g1.gif",
			previewUrl: "https://media.example/g1.webp",
			width: 200,
			height: 100,
		};

		expect(
			toLiveEvents(
				frame("preferencesEvent", {
					preferences: {
						notificationLevel: "nothing",
						communityOrder: [COMMUNITY],
						emojiPackOrder: [PACK],
						mutes: [
							{
								subject: {
									$type: "social.colibri.beta.actor.defs#mutedThread",
									thread: THREAD,
								},
								createdAt: "2026-10-15T10:00:00.000Z",
							},
						],
						leftThreads: [
							{ thread: THREAD, leftAt: "2026-10-16T10:00:00.000Z" },
						],
						gifFavorites: [gif],
						shareActivity: true,
						spaceNotifications: [
							{ community: COMMUNITY, level: "mentionsAndReplies" },
							{ community: "did:plc:other", level: "loud" },
						],
						clientPreferences: {
							$type: "social.colibri.beta.actor.defs#clientPreferences",
							theme: "light",
							controls: {
								$type: "social.colibri.beta.actor.defs#controls",
								swipeLeftAction: "reply",
							},
						},
						composerState: {
							emojiUsage: [
								{
									emoji: "🦜",
									count: 2,
									lastUsed: "2026-10-15T10:00:00.000Z",
								},
							],
							skinTone: 9,
							recentGifs: [gif],
						},
					},
				}),
			),
		).toEqual([
			{
				$type: "preferencesEvent",
				preferences: {
					notificationLevel: "nothing",
					communityOrder: [COMMUNITY],
					emojiPackOrder: [PACK],
					shareActivity: true,
					listeningSource: "all",
					gifFavorites: [gif],
					mutes: [
						{
							subject: { kind: "thread", thread: THREAD },
							createdAt: "2026-10-15T10:00:00.000Z",
						},
					],
					blocks: [],
					leftThreads: [{ thread: THREAD, leftAt: "2026-10-16T10:00:00.000Z" }],
					spaceLevels: { [COMMUNITY]: "mentionsAndReplies" },
					spaceModeration: {},
					client: { theme: "light", controls: { swipeLeftAction: "reply" } },
					composer: {
						emojiUsage: {
							"🦜": {
								count: 2,
								lastUsed: Date.parse("2026-10-15T10:00:00.000Z"),
							},
						},
						skinTone: 0,
						recentGifs: [gif],
					},
				},
			},
		]);
	});

	it("maps the blocks a preferences frame carries", () => {
		const events = toLiveEvents(
			frame("preferencesEvent", {
				preferences: {
					notificationLevel: "all",
					communityOrder: [],
					mutes: [],
					gifFavorites: [],
					blocks: [
						{ subject: ALICE, createdAt: "2026-10-15T10:00:00.000Z" },
						{ subject: "not-a-did", createdAt: "2026-10-15T10:00:00.000Z" },
					],
				},
			}),
		);

		expect(events).toHaveLength(1);

		expect(
			events[0]?.$type === "preferencesEvent" && events[0].preferences.blocks,
		).toEqual([{ subject: ALICE, createdAt: "2026-10-15T10:00:00.000Z" }]);
	});
});

describe("rate limit frames", () => {
	it("maps a refused record to a rateLimitedEvent", () => {
		expect(
			toLiveEvents(
				frame("rateLimited", {
					space: GENERAL,
					collection: "social.colibri.beta.message",
					rkey: "3kmsg",
					scope: "channel",
					windowMs: 1000,
					limit: 5,
				}),
			),
		).toEqual([
			{
				$type: "rateLimitedEvent",
				channel: GENERAL,
				collection: "social.colibri.beta.message",
				rkey: "3kmsg",
				scope: "channel",
				windowMs: 1000,
				limit: 5,
			},
		]);
	});

	it("drops a refusal with a scope it doesn't know", () => {
		expect(
			toLiveEvents(
				frame("rateLimited", {
					space: GENERAL,
					collection: "social.colibri.beta.message",
					rkey: "3kmsg",
					scope: "planet",
					windowMs: 1000,
					limit: 5,
				}),
			),
		).toEqual([]);
	});
});
