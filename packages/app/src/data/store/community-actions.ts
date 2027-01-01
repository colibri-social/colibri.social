import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { Did, SpaceRef } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { skeyOf, threadRef } from "../ids";
import type { createNotificationStore } from "../notifications";
import type { CommunityImageKind, UpdateCommunityInput } from "../source";
import type { Communities } from "./communities";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import type { PresenceState } from "./presence";
import type { Summaries } from "./summaries";
import type { Threads } from "./threads";
import type { Invalidation } from "./types";
import type { UnreadStore } from "./unread";

const LEAVE_LOCALLY_CODES = new Set<string>([
	"UpstreamFailure",
	"Timeout",
	"NetworkFailed",
	"CommunityNotFound",
	"NotAMember",
]);

const log = createLogger("store");

type CommunityActionDeps = {
	communities: Communities;
	summaries: Summaries;
	unread: UnreadStore;
	presence: PresenceState;
	notifications: ReturnType<typeof createNotificationStore>;
	markThreadSeen: Threads["markThreadSeen"];
	invalidate: (community: Did, scope: keyof Invalidation) => void;
};

export const createCommunityActions = (
	core: StoreCore,
	deps: CommunityActionDeps,
) => {
	const { source, cache, spaceCache, viewer, memberLoads, channels } = core;
	const { unread, presence, notifications, invalidate } = deps;
	const { communities, loadedCommunities } = deps.communities;

	const unseenInCommunity = (community: Did) => {
		return notifications
			.items()
			.filter(
				(entry) => !entry.seenAt && communityOfRef(entry.channel) === community,
			)
			.map((entry) => entry.id);
	};

	const unreadThreads = (community: Did) => {
		const refs = new Set<SpaceRef>();

		for (const [slug, entry] of Object.entries(
			unread.unread[community] ?? {},
		)) {
			if (entry.thread === "joined" && (entry.hasUnread || entry.mentions)) {
				refs.add(threadRef(community, slug));
			}
		}

		for (const load of core.threadLoads.values()) {
			for (const { space, viewer } of load.peek?.() ?? []) {
				if (communityOfRef(space) !== community) continue;

				if ((viewer.following && viewer.hasUnread) || viewer.unreadMentions) {
					refs.add(space);
				}
			}
		}

		return refs;
	};

	const dropCommunity = (community: Did) => {
		batch(() => {
			communities.update((list) =>
				list.filter((entry) => entry.did !== community),
			);

			cache?.forgetCommunity(community);
			deps.summaries.forgetLive((ref) => communityOfRef(ref) === community);

			for (const key of [...unread.readStates.keys()]) {
				if (key.startsWith(`${community} `)) unread.readStates.delete(key);
			}

			unread.unreadLoads.delete(community);
			spaceCache?.forgetCommunity(community);
		});

		const ids = unseenInCommunity(community);

		if (ids.length) void notifications.markRead(ids).catch(() => {});
	};

	const forgetRemoved = (community: Did) => {
		dropCommunity(community);
		void source.forgetCommunity({ community }).catch(() => {});
	};

	const refreshedForNotification = new Set<string>();

	source.subscribe((event) => {
		if (event.$type !== "notificationEvent") return;

		const community = event.notification.community;
		const listed = untrack(loadedCommunities.value);

		if (!listed || refreshedForNotification.has(community)) return;
		if (listed.some((entry) => entry.did === community)) return;

		refreshedForNotification.add(community);
		void communities.refresh();
	});

	const refreshedForTyping = new Set<string>();

	source.subscribe((event) => {
		if (event.$type !== "typingEvent") return;

		const community = communityOfRef(event.channel);
		const members = memberLoads.get(community);
		const loaded = untrack(() => members?.peek?.());
		const key = `${community} ${event.did}`;

		if (!members || !loaded || refreshedForTyping.has(key)) return;
		if (loaded.some((member) => member.actor.did === event.did)) return;

		refreshedForTyping.add(key);
		void members.refresh();
	});

	source.subscribe((event) => {
		if (event.$type === "memberJoinEvent") {
			const joined = event.member.actor;

			memberLoads
				.get(event.community)
				?.update((list) =>
					list.some((entry) => entry.actor.did === joined.did)
						? list
						: [...list, event.member],
				);

			if (joined.did === viewer.did) {
				void communities.refresh();

				return;
			}

			invalidate(event.community, "community");

			if (joined.presence && !untrack(() => presence.presence[joined.did])) {
				presence.seededPresence.delete(joined.did);
				presence.presences.put(joined.did, joined.presence);
			}

			return;
		}

		if (event.$type === "memberLeaveEvent") {
			if (event.subject === viewer.did) {
				forgetRemoved(event.community);

				return;
			}

			invalidate(event.community, "community");

			memberLoads
				.get(event.community)
				?.update((list) =>
					list.filter((entry) => entry.actor.did !== event.subject),
				);

			return;
		}

		if (event.$type === "communityRemovedEvent") {
			forgetRemoved(event.community);

			return;
		}

		if (event.$type !== "communityEvent") return;

		const view = event.community;

		if (event.event === "delete") {
			forgetRemoved(view.did);

			return;
		}

		communities.update((list) =>
			list.some((entry) => entry.did === view.did)
				? list.map((entry) => (entry.did === view.did ? view : entry))
				: event.event === "create"
					? [...list, view]
					: list,
		);
	});

	return {
		update: (input: UpdateCommunityInput) => source.updateCommunity(input),
		setImage: async (
			community: Did,
			kind: CommunityImageKind,
			file: File | null,
			onProgress?: (fraction: number) => void,
		) => {
			const view = file
				? await source.putCommunityImage({
						community,
						kind,
						file,
						onProgress,
					})
				: await source.deleteCommunityImage({ community, kind });

			communities.update((list) =>
				list.map((entry) => (entry.did === community ? view : entry)),
			);

			return view;
		},
		remove: async (community: Did) => {
			await source.deleteCommunity({ community });
			dropCommunity(community);
		},
		leave: async (community: Did) => {
			await source.leaveCommunity({ community });
			dropCommunity(community);
		},
		leaveUnreachable: async (community: Did) => {
			try {
				await source.leaveCommunity({ community });
			} catch (error) {
				const { code } = classifyThrown(error);

				if (!LEAVE_LOCALLY_CODES.has(code)) throw error;

				log.info("leaving an unreachable Space locally", { code });
				await source.forgetCommunity({ community });
			}

			dropCommunity(community);
		},
		transferOwnership: async (community: Did, subject: Did) => {
			const result = await source.transferOwnership({ community, subject });

			try {
				const view = await source.getCommunity(community);

				communities.update((list) =>
					list.map((entry) => (entry.did === community ? view : entry)),
				);
			} catch (error) {
				log.warn("community refresh after transfer failed", {
					code: classifyThrown(error).code,
				});
			}

			return result;
		},
		markRead: async (community: Did) => {
			const views =
				core.channelLoads.get(community)?.value() ??
				(await source.listChannels(community));

			for (const view of views) {
				const feed = channels.get(view.space);

				feed?.markRead();
				feed?.clearUnreadMarker();

				const slug = skeyOf(view.space);

				unread.noteRead(view.space);

				const state = unread.unread[community]?.[slug];

				if (state?.hasUnread || state?.mentions) {
					unread.setUnread(community, slug, {
						...state,
						hasUnread: false,
						mentions: 0,
					});
				}

				void source.markRead(view.space).catch(() => {});
			}

			for (const ref of untrack(() => unreadThreads(community))) {
				const feed = channels.get(ref);

				feed?.markRead();
				feed?.clearUnreadMarker();
				unread.noteRead(ref);
				deps.markThreadSeen(ref);

				void source.markRead(ref).catch(() => {});
			}

			const ids = unseenInCommunity(community);

			if (ids.length) await notifications.markRead(ids);
		},
	};
};
