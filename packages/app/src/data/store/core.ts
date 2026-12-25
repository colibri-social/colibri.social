import type {
	CategoryView,
	ChannelView,
	Did,
	MemberView,
	ProfileView,
	RoleView,
	SpaceRef,
	ThreadView,
} from "@colibri-social/sdk";
import type { VirtualAnchor } from "@colibri-social/ui";
import {
	type Accessor,
	createEffect,
	createMemo,
	createSignal,
	getOwner,
	runWithOwner,
	untrack,
} from "solid-js";
import { createStore } from "solid-js/store";
import { createPendingChannels } from "../pending-channels";
import type { DataSource } from "../source";
import { appVisible } from "../visibility";
import type {
	ChannelData,
	DataStoreOptions,
	FeedControl,
	HistoryRange,
	MutableLoad,
	SpaceData,
} from "./types";

type ShownChannel = { ref: SpaceRef };

export const createStoreCore = (
	source: DataSource,
	options: DataStoreOptions,
) => {
	const owner = getOwner();
	const spaceCache = options.spaces;
	const snapshot = spaceCache?.snapshot();

	const persist = (track: () => void) => {
		if (!spaceCache) return;

		runWithOwner(owner, () => createEffect(track));
	};

	const [viewer, setViewer] = createStore<ProfileView>(source.viewer());
	const [shownChannels, setShownChannels] = createSignal<ShownChannel[]>([]);
	const viewing = createMemo(() => shownChannels().at(-1)?.ref);
	let resumes = 0;

	const currentEpoch = () => {
		const live = untrack(() => options.live?.epoch());

		return live === undefined ? undefined : `${live}:${resumes}`;
	};

	const clock = options.now ?? Date.now;

	const visibleChannels = (): readonly SpaceRef[] => {
		return shownChannels().map((entry) => entry.ref);
	};

	const isViewing = (ref: SpaceRef) => {
		return shownChannels().some((entry) => entry.ref === ref);
	};

	const showChannel = (ref: SpaceRef): (() => void) => {
		const shown: ShownChannel = { ref };

		setShownChannels((entries) => [...entries, shown]);

		return () => {
			setShownChannels((entries) => entries.filter((entry) => entry !== shown));
		};
	};

	const setViewing = (ref?: SpaceRef) => {
		setShownChannels(ref ? [{ ref }] : []);
	};

	const onScreen = (ref: SpaceRef) => {
		return untrack(() => isViewing(ref) && appVisible());
	};

	return {
		owner,
		source,
		options,
		snapshot,
		spaceCache,
		cache: options.cache,
		clock,
		pendingChannels: createPendingChannels(clock),
		persist,
		viewer,
		setViewer,
		viewing,
		visibleChannels,
		isViewing,
		showChannel,
		setViewing,
		onScreen,
		currentEpoch,
		bumpEpoch: () => {
			resumes += 1;
		},
		memberLoads: new Map<Did, MutableLoad<MemberView[]>>(),
		memberStarts: new Map<Did, () => void>(),
		coreReady: new Map<Did, Accessor<boolean>>(),
		roleLoads: new Map<Did, MutableLoad<RoleView[]>>(),
		channelLoads: new Map<Did, MutableLoad<ChannelView[]>>(),
		categoryLoads: new Map<Did, MutableLoad<CategoryView[]>>(),
		threadLoads: new Map<SpaceRef, MutableLoad<ThreadView[]>>(),
		threadMemberLoads: new Map<SpaceRef, MutableLoad<Did[]>>(),
		spaces: new Map<Did, SpaceData>(),
		channels: new Map<SpaceRef, ChannelData>(),
		scrollPositions: new Map<SpaceRef, VirtualAnchor>(),
		feedControls: new Map<SpaceRef, FeedControl>(),
		historyRanges: new Map<SpaceRef, HistoryRange>(),
		holds: new Map<SpaceRef, { count: number; release: () => void }>(),
	};
};

export type StoreCore = ReturnType<typeof createStoreCore>;
