import { createLogger } from "@colibri-social/lib";
import type { CommunityView, Did } from "@colibri-social/sdk";
import {
	createEffect,
	createRoot,
	onCleanup,
	runWithOwner,
	untrack,
} from "solid-js";
import { isVoiceChannel } from "../ids";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import type { MutableLoad, SpaceData } from "./types";

const SPACE_SETUP_WAIT_MS = 20_000;
const SPACE_SETUP_POLL_MS = 2_000;
const SPACE_SETUP_GIVE_UP_MS = 120_000;

const log = createLogger("store");

type SpaceSetupDeps = {
	communities: MutableLoad<CommunityView[]>;
	space: (community: CommunityView) => SpaceData;
	refetchCommunity: (community: Did) => Promise<unknown>;
	syncViewer: (community: Did) => void;
};

export const createSpaceSetup = (core: StoreCore, deps: SpaceSetupDeps) => {
	const { source, options, owner, coreReady, channelLoads, channels } = core;
	const setupWatches = new Set<() => void>();

	onCleanup(() => {
		for (const stop of [...setupWatches]) stop();
	});

	const refreshSetup = (community: Did) => {
		for (const load of [
			channelLoads.get(community),
			core.categoryLoads.get(community),
			core.memberLoads.get(community),
		]) {
			void load?.refresh();
		}

		void deps.refetchCommunity(community);

		void core.roleLoads
			.get(community)
			?.refresh()
			.then(() => deps.syncViewer(community));
	};

	const hasTextChannel = (community: Did) => {
		return (channelLoads.get(community)?.value() ?? []).some(
			(channel) => !isVoiceChannel(channel),
		);
	};

	const viewerIsMember = (community: Did) => {
		return !!deps.communities.value()?.find((view) => view.did === community)
			?.viewer.isMember;
	};

	const peopleLoaded = (community: Did) => {
		return (
			!!core.roleLoads.get(community)?.value() &&
			!!core.memberLoads.get(community)?.value()
		);
	};

	const reloadFailedFeeds = (community: Did) => {
		for (const [ref, feed] of channels) {
			if (communityOfRef(ref) !== community) continue;

			if (untrack(feed.loadError)) void feed.reload();
		}
	};

	return (community: CommunityView) => {
		return new Promise<boolean>((resolve) => {
			const did = community.did;

			runWithOwner(owner, () => deps.space(community));

			createRoot((disposeWatch) => {
				let settled = false;

				const settle = (ready: boolean) => {
					if (settled) return;

					settled = true;
					resolve(ready);
				};

				const poll = setInterval(
					() => refreshSetup(did),
					options.spaceSetup?.pollMs ?? SPACE_SETUP_POLL_MS,
				);

				const waited = setTimeout(() => {
					log.warn("space setup is slow", { code: "Timeout" });
					settle(false);
				}, options.spaceSetup?.waitMs ?? SPACE_SETUP_WAIT_MS);

				const abandoned = setTimeout(() => {
					log.warn("space setup gave up", { code: "Timeout" });
					stop();
				}, SPACE_SETUP_GIVE_UP_MS);

				const unsubscribe = source.subscribe((event) => {
					if (event.$type !== "communityProgressEvent") return;

					if (event.community === did && event.step === "done") {
						refreshSetup(did);
					}
				});

				const stop = () => {
					clearInterval(poll);
					clearTimeout(waited);
					clearTimeout(abandoned);
					unsubscribe();
					setupWatches.delete(stop);
					settle(false);
					disposeWatch();
				};

				setupWatches.add(stop);

				createEffect(() => {
					if (!coreReady.get(did)?.() || !hasTextChannel(did)) return;
					if (!viewerIsMember(did)) return;

					clearTimeout(waited);
					settle(true);
					reloadFailedFeeds(did);

					if (peopleLoaded(did)) queueMicrotask(stop);
				});
			});
		});
	};
};
