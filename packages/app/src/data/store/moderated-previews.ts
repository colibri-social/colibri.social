import { isThreadSpace } from "@colibri-social/lib";
import type {
	CommunityView,
	Did,
	LiveEvent,
	SpaceRef,
} from "@colibri-social/sdk";
import { createEffect, onCleanup, untrack } from "solid-js";
import { canSeeHiddenMessages } from "../preferences/moderation";
import type { StoreCore } from "./core";
import { communityOfRef } from "./helpers";
import type { Summaries } from "./summaries";
import type { Load } from "./types";

const REFRESH_DELAY_MS = 50;

type MessageLabelEvent = Extract<LiveEvent, { $type: "messageLabelEvent" }>;

type ModeratedPreviewDeps = {
	communities: Load<CommunityView[]>;
	summaries: Summaries;
};

export const createModeratedPreviews = (
	core: StoreCore,
	deps: ModeratedPreviewDeps,
) => {
	const { source, threadLoads } = core;
	const { communities, summaries } = deps;
	const { preferences } = source;
	const { lastMessages } = summaries;
	const queued = new Set<SpaceRef>();
	const applied = new Map<Did, boolean>();
	let timer: ReturnType<typeof setTimeout> | undefined;

	const loadedThread = (ref: SpaceRef) => {
		for (const load of threadLoads.values()) {
			const thread = untrack(() => load.peek?.())?.find(
				(entry) => entry.space === ref,
			);

			if (thread) return { load, thread };
		}

		return undefined;
	};

	const refreshThread = async (ref: SpaceRef) => {
		const known = untrack(() => lastMessages[ref]?.rkey);

		await loadedThread(ref)?.load.refresh();
		summaries.dropSummary(ref, known);
	};

	const refreshCommunity = (community: Did) => {
		if (!core.spaces.has(community)) return;

		void summaries.loadSummaries(community);

		for (const [parent, load] of threadLoads) {
			if (communityOfRef(parent) === community) void load.refresh();
		}
	};

	const flush = () => {
		const refs = [...queued];

		timer = undefined;
		queued.clear();

		for (const ref of refs) {
			if (isThreadSpace(ref)) void refreshThread(ref);
			else void summaries.loadSummaries(communityOfRef(ref), ref);
		}
	};

	const isPreviewed = (ref: SpaceRef, rkey: string) => {
		return (
			untrack(() => lastMessages[ref]?.rkey) === rkey ||
			loadedThread(ref)?.thread.lastMessage?.rkey === rkey
		);
	};

	const onLabel = (event: MessageLabelEvent) => {
		if (event.val !== "hidden") return;

		if (
			event.event === "create" &&
			!isPreviewed(event.space, event.subject.rkey)
		) {
			return;
		}

		queued.add(event.space);
		timer ??= setTimeout(flush, REFRESH_DELAY_MS);
	};

	onCleanup(() => clearTimeout(timer));

	createEffect(() => {
		if (!preferences.loaded() || preferences.saving()) return;

		for (const space of communities.value() ?? []) {
			if (!canSeeHiddenMessages(space)) continue;

			const hides = preferences.hidesModerated(space.did);
			const known = applied.get(space.did);

			applied.set(space.did, hides);

			if (known !== undefined && known !== hides) {
				untrack(() => refreshCommunity(space.did));
			}
		}
	});

	return { onLabel };
};

export type ModeratedPreviews = ReturnType<typeof createModeratedPreviews>;
