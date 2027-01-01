import type { Did, SpaceRef, ThreadView } from "@colibri-social/sdk";
import {
	batch,
	createContext,
	createRoot,
	createSignal,
	onCleanup,
	useContext,
} from "solid-js";
import { createAccessStore } from "../access-store";
import { createEmojiStore } from "../emoji-store";
import { skeyOf, spaceKey } from "../ids";
import { createJumpRequests } from "../jump";
import { createLegacyCommunities } from "../legacy-communities";
import { isPingNotification, notificationTarget } from "../notification-alerts";
import {
	createNotificationStore,
	createSpaceNotificationPrefs,
} from "../notifications";
import { createRecordStore } from "../record-store";
import type { DataSource, Simulation } from "../source";
import { createSpaceDirectory } from "../space-directory";
import { connectVoice } from "../voice";
import { createBackgroundGate } from "./background-gate";
import { createBoot } from "./boot";
import { createCatchUp } from "./catch-up";
import { createChannelFeeds } from "./channel";
import { createChannelActions } from "./channel-actions";
import { createChannelLists } from "./channel-lists";
import { createCommunities } from "./communities";
import { createCommunityActions } from "./community-actions";
import { createStoreCore } from "./core";
import { createFeeds } from "./feeds";
import { communityOfRef, muteSubjectOf } from "./helpers";
import { createInvalidation } from "./invalidation";
import { withJoinRefresh } from "./join";
import { watchLiveFeed } from "./live-feed";
import { createMessageMoves } from "./message-moves";
import { createModeratedPreviews } from "./moderated-previews";
import { createOwnReactions } from "./own-reactions";
import { createPresence } from "./presence";
import { watchReadCursors } from "./read-cursors";
import { watchSignedMedia } from "./signed-media";
import { createSpaceBuilder } from "./space";
import { createSpaceSetup } from "./space-setup";
import { createSummaries } from "./summaries";
import { createThreadActions } from "./thread-actions";
import { createThreads } from "./threads";
import type { DataStoreOptions } from "./types";
import { createUnread } from "./unread";
import { createViewerActions, persistViewer } from "./viewer";
import { createViewing } from "./viewing";
import { createWrites } from "./writes";

export { BOOT_CAP_MS } from "./boot";
export { appViewHost, unavailableRetryDelay } from "./helpers";
export type {
	ChannelData,
	DataStoreOptions,
	Load,
	PendingUpload,
	ProfileDraft,
	ProfileSaveProgress,
	SpaceData,
	WriteFailure,
} from "./types";

export const createDataStore = (
	source: DataSource,
	options: DataStoreOptions = {},
) => {
	return createRoot((dispose) => {
		const core = createStoreCore(source, options);
		const viewer = core.viewer;
		const [simulation, setSimulationSignal] = createSignal(source.simulation());
		const communityStore = createCommunities(core);
		const { communities } = communityStore;

		persistViewer(core);

		const summaries = createSummaries(core);

		const invalidation = createInvalidation(core, {
			communities,
			loadSummaries: (community) => summaries.loadSummaries(community),
			loadUnread: (community) => unread.loadUnread(community),
			applyViewer: (next) => viewerActions.applyViewer(next),
		});

		const presence = createPresence(core);
		const unread = createUnread(core, summaries.lastMessages);
		const viewing = createViewing(core);
		const threadOpenedAt = createRecordStore<number>();
		const writes = createWrites(core);
		const ownReactions = createOwnReactions();

		const notifications = createNotificationStore(source, (views, seen) => {
			const counts = new Map<SpaceRef, number>();

			for (const view of views) {
				if (!isPingNotification(view)) continue;

				const ref = notificationTarget(view) as SpaceRef;

				counts.set(ref, (counts.get(ref) ?? 0) + 1);
			}

			batch(() => {
				for (const [ref, count] of counts) {
					const community = communityOfRef(ref);
					const slug = skeyOf(ref);
					const current = unread.unread[community]?.[slug];

					if (!current) continue;

					unread.setUnread(community, slug, {
						...current,
						mentions: Math.max(0, current.mentions + (seen ? -count : count)),
					});
				}
			});
		});

		const jumps = createJumpRequests();
		const spaceNotifications = createSpaceNotificationPrefs(source.preferences);

		const space = createSpaceBuilder(core, {
			gate: createBackgroundGate(core),
			summaries,
			unread,
			presence,
			syncViewer: invalidation.syncViewer,
			spaceNotifications,
			notifications,
		});

		unread.watchNotifications(notifications);

		const threads = createThreads(core, unread);

		watchReadCursors(core, {
			unread,
			lastMessages: summaries.lastMessages,
			notifications,
		});

		const threadActions = createThreadActions(core, {
			threads,
			outbox: writes.outbox,
			notifications,
			threadOpenedAt: (ref) => threadOpenedAt.get(ref),
		});

		const channelLists = createChannelLists(core, { summaries, unread });

		const { channelActions, categoryActions } = createChannelActions(
			core,
			channelLists,
		);

		const communityActions = createCommunityActions(core, {
			communities: communityStore,
			summaries,
			unread,
			presence,
			notifications,
			markThreadSeen: threads.markThreadSeen,
			invalidate: invalidation.invalidate,
		});

		const channel = createChannelFeeds({
			core,
			writes,
			ownReactions,
			summaries,
			unread,
			threads,
			notifications,
			jumps,
			...createFeeds(core),
		});

		const previews = createModeratedPreviews(core, { communities, summaries });

		watchLiveFeed(core, {
			summaries,
			writes,
			ownReactions,
			unread,
			threads,
			previews,
			presence,
			notifications,
			applyViewer: (next) => viewerActions.applyViewer(next),
		});

		const viewerActions = createViewerActions(core, presence);
		const moves = createMessageMoves(core, writes, summaries, notifications);

		const emojiStore = createEmojiStore(
			source,
			() => viewer.did,
			() => communities.value() ?? [],
			{
				seed: core.snapshot?.emoji,
				offer: (emoji) => core.spaceCache?.offerEmoji(emoji),
			},
			() => source.preferences.emojiPackOrder(),
		);

		const { catchUp, refreshMedia, pauseCatchUp } = createCatchUp(core, {
			communities,
			loadUnread: unread.loadUnread,
			loadSummaries: summaries.loadSummaries,
			syncViewer: invalidation.syncViewer,
			resumeEmoji: () => emojiStore.resume(),
			refreshEmojiMedia: (before) => emojiStore.refreshMedia(before),
			refreshNotifications: () => notifications.refresh(),
			resumeAccess: () => accessStore.resume(),
		});

		watchSignedMedia(refreshMedia);

		const bootReady = createBoot(core, communities, space);

		const whenSpaceReady = createSpaceSetup(core, {
			communities,
			space,
			refetchCommunity: invalidation.refetchCommunity,
			syncViewer: invalidation.syncViewer,
		});

		const accessStore = createAccessStore({
			source,
			memberLoads: core.memberLoads,
		});

		const legacy = createLegacyCommunities({
			source,
			onMigrated: () => communities.refresh(),
		});

		onCleanup(legacy.dispose);

		const store = {
			legacy,
			access: withJoinRefresh(accessStore, {
				source,
				communities,
				spaceNotifications,
			}),
			emoji: emojiStore,
			moveMessages: moves.moveMessages,
			viewer,
			saveProfile: viewerActions.saveProfile,
			setStatus: viewerActions.setStatus,
			setOnlineState: viewerActions.setOnlineState,
			notifications,
			spaceNotifications,
			jumps,
			scrollPositions: core.scrollPositions,
			threads: threadActions,
			threadsOf: threads.threadsOf,
			cachedThreads: (ref: SpaceRef): readonly ThreadView[] | undefined =>
				core.threadLoads.get(ref)?.peek?.(),
			threadMembersOf: threads.threadMembersOf,
			channels: channelActions,
			categories: categoryActions,
			community: communityActions,
			communities,
			directory: createSpaceDirectory(source, communities),
			whenSpaceReady,
			space,
			channel,
			unavailableSpaces: communityStore.unavailableSpaces,
			retryUnavailable: communityStore.retryUnavailable,
			spaceByKey: (slug: string) =>
				communities.value()?.find((entry) => spaceKey(entry) === slug),
			presenceOf: (did: Did) => presence.presence[did],
			inVoice: (channel: string): readonly Did[] =>
				presence.voiceRoster().get(channel) ?? [],
			isSpeaking: (did: Did) => !!presence.speaking[did],
			setVoice: viewerActions.setVoice,
			nonceFor: (rkey: string) => writes.sentNonces.get(rkey),
			peekMessage: moves.peekMessage,
			forward: moves.forward,
			outbox: {
				pendingCount: writes.outbox.pendingCount,
				flush: writes.outbox.flush,
				drain: writes.outbox.drain,
				isRateLimited: writes.outbox.isRateLimited,
			},
			onWriteFailed: writes.onWriteFailed,
			viewing: core.viewing,
			visibleChannels: core.visibleChannels,
			isViewing: core.isViewing,
			showChannel: (ref: SpaceRef) => {
				threadOpenedAt.put(ref, core.clock());

				return core.showChannel(ref);
			},
			setViewing: (ref?: SpaceRef) => {
				if (ref) threadOpenedAt.put(ref, core.clock());

				core.setViewing(ref);
			},
			holdChannel: viewing.holdChannel,
			lastChannel: viewing.lastChannel,
			lastSpace: viewing.lastSpace,
			bootReady,
			lastMessage: (ref: SpaceRef) => summaries.lastMessages[ref],
			setLastChannel: viewing.setLastChannel,
			rememberedPane: viewing.rememberedPane,
			rememberPane: viewing.rememberPane,
			readFresh: (ref: SpaceRef) => unread.isFresh(communityOfRef(ref)),
			awaitReadFresh: (ref: SpaceRef) => unread.awaitFresh(communityOfRef(ref)),
			isMuted: (ref: SpaceRef) =>
				source.preferences.isMuted(muteSubjectOf(ref)),
			setMuted: (ref: SpaceRef, muted: boolean) => {
				void source.preferences.setMuted(muteSubjectOf(ref), muted);
			},
			preferences: source.preferences,
			controls: source.preferences.controls,
			source,
			uploadLimit: () => source.uploadLimit(),
			simulation: () => simulation(),
			setSimulation: (next: Partial<Simulation>) => {
				source.setSimulation(next);
				setSimulationSignal(source.simulation());
				writes.outbox.flush();
			},
			setControls: source.preferences.setControls,
			typing: (ref: SpaceRef) => source.typing(ref),
			catchUp,
			pauseCatchUp,
			dispose: () => {
				ownReactions.dispose();
				summaries.tails.clear();
				summaries.summaryAnchors.clear();
				writes.outbox.dispose();
				dispose();
			},
		};

		connectVoice(store);

		return store;
	});
};

export type DataStore = ReturnType<typeof createDataStore>;

export const DataContext = createContext<DataStore>();

export const useData = () => {
	const store = useContext(DataContext);

	if (!store) throw new Error("useData needs a DataContext provider");

	return store;
};
