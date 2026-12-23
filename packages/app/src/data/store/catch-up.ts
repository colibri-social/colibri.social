import type { CommunityView, Did, SpaceRef } from "@colibri-social/sdk";
import { onCleanup, untrack } from "solid-js";
import { MEDIA_REFRESH_LEAD_MS } from "../media-expiry";
import { type CatchUpTask, createCatchUpQueue } from "../resume";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import type { MutableLoad } from "./types";

const CATCH_UP_SPACING_MS = 1_000;

type CatchUpDeps = {
	communities: MutableLoad<CommunityView[]>;
	loadUnread: (community: Did) => Promise<void>;
	loadSummaries: (community: Did) => Promise<void>;
	syncViewer: (community: Did) => void;
	resumeEmoji: () => void;
	refreshEmojiMedia: (before: number) => void;
	refreshNotifications: () => Promise<unknown>;
	resumeAccess: () => Promise<unknown>;
};

export const createCatchUp = (core: StoreCore, deps: CatchUpDeps) => {
	const { source, feedControls, threadLoads } = core;
	const backfill = createCatchUpQueue();

	onCleanup(backfill.cancel);

	let lastCatchUp = Number.NEGATIVE_INFINITY;

	const shownRefs = () => {
		const shown = new Set<SpaceRef>(core.holds.keys());
		const current = untrack(core.viewing);

		if (current) shown.add(current);

		return shown;
	};

	const refreshShown = (shown: ReadonlySet<SpaceRef>) => {
		for (const ref of shown) {
			void feedControls.get(ref)?.refresh();
			void threadLoads.get(ref)?.refresh();
		}
	};

	const refreshMedia = () => {
		const shown = shownRefs();
		const communities = new Set<Did>();

		refreshShown(shown);
		void deps.communities.refresh();
		deps.refreshEmojiMedia(Date.now() + MEDIA_REFRESH_LEAD_MS);

		for (const ref of shown) {
			const community = communityOfRef(ref);

			if (community) communities.add(community);
		}

		for (const community of communities) {
			void core.memberLoads.get(community)?.refresh();
		}
	};

	const viewedCommunity = () => {
		const ref = untrack(core.viewing);

		return ref ? communityOfRef(ref) : undefined;
	};

	const layoutTasks = (community: Did): CatchUpTask[] => {
		return [
			() => deps.loadUnread(community),
			() => deps.loadSummaries(community),
			async () => core.categoryLoads.get(community)?.refresh(),
			async () => core.channelLoads.get(community)?.refresh(),
		];
	};

	const peopleTasks = (community: Did): CatchUpTask[] => {
		return [
			async () => {
				await core.roleLoads.get(community)?.refresh();
				deps.syncViewer(community);
			},
			async () => core.memberLoads.get(community)?.refresh(),
		];
	};

	const catchUp = () => {
		core.bumpEpoch();

		const now = Date.now();

		if (now - lastCatchUp < CATCH_UP_SPACING_MS) return;

		lastCatchUp = now;
		backfill.cancel();

		const shown = shownRefs();

		refreshShown(shown);

		void deps.communities.refresh();
		void source.preferences.refresh();
		deps.resumeEmoji();

		void deps.refreshNotifications();

		const queued: CatchUpTask[] = [];

		const viewed = viewedCommunity();
		const others = [...core.spaces.keys()].filter((did) => did !== viewed);

		if (viewed && core.spaces.has(viewed)) {
			queued.push(...layoutTasks(viewed), ...peopleTasks(viewed));
		}

		for (const community of others) queued.push(...layoutTasks(community));

		for (const [ref, control] of [...feedControls].reverse()) {
			if (!shown.has(ref)) queued.push(control.catchUp);
		}

		for (const [ref, load] of threadLoads) {
			if (!shown.has(ref)) queued.push(load.refresh);
		}

		for (const community of others) queued.push(...peopleTasks(community));

		queued.push(deps.resumeAccess);

		void backfill.run(queued);
	};

	return { catchUp, refreshMedia, pauseCatchUp: backfill.cancel };
};
