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

		for (const community of core.spaces.keys()) {
			queued.push(
				() => deps.loadUnread(community),
				() => deps.loadSummaries(community),
				async () => core.categoryLoads.get(community)?.refresh(),
				async () => core.channelLoads.get(community)?.refresh(),
			);
		}

		for (const [ref, control] of [...feedControls].reverse()) {
			if (!shown.has(ref)) queued.push(control.catchUp);
		}

		for (const [ref, load] of threadLoads) {
			if (!shown.has(ref)) queued.push(load.refresh);
		}

		for (const [community, roles] of core.roleLoads) {
			queued.push(() => roles.refresh().then(() => deps.syncViewer(community)));
		}

		for (const members of core.memberLoads.values()) {
			queued.push(members.refresh);
		}

		queued.push(deps.resumeAccess);

		void backfill.run(queued);
	};

	return { catchUp, refreshMedia, pauseCatchUp: backfill.cancel };
};
