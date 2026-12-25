import {
	type Did,
	placementOf,
	type SpaceRef,
	type ThreadView,
} from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { channelSlug, skeyOf } from "../ids";
import type { createNotificationStore } from "../notifications";
import type { StoreCore } from "./core";
import { communityOfRef, readKey } from "./helpers";
import type { Summaries } from "./summaries";
import type { MutableLoad } from "./types";
import type { UnreadStore } from "./unread";

type ReadCursorDeps = {
	unread: UnreadStore;
	lastMessages: Summaries["lastMessages"];
	notifications: ReturnType<typeof createNotificationStore>;
};

export const watchReadCursors = (core: StoreCore, deps: ReadCursorDeps) => {
	const { source, channelLoads, threadLoads, feedControls } = core;
	const { unread, lastMessages, notifications } = deps;

	const applyReadCursors = (
		community: Did,
		cursors: readonly { channel: string; cursor: string }[],
	) => {
		const refs = new Map<string, SpaceRef>();

		for (const channel of untrack(
			() => channelLoads.get(community)?.value() ?? [],
		)) {
			refs.set(channelSlug(channel), channel.space);
		}

		const staleThreads = new Set<MutableLoad<ThreadView[]>>();
		let staleChannels = false;

		batch(() => {
			for (const { channel: slug, cursor } of cursors) {
				const key = readKey(community, slug);
				const known = unread.readStates.get(key);
				const latest = refs.get(slug);
				const last = latest ? lastMessages[latest] : undefined;
				const newest = last && placementOf(last);

				if (known && (!known.cursor || cursor > known.cursor)) {
					unread.readStates.set(key, {
						cursor,
						hasUnread: known.hasUnread && (!newest || newest > cursor),
					});
				}

				const state = unread.unread[community]?.[slug];

				if (state?.hasUnread || state?.mentions) {
					if (newest !== undefined && cursor >= newest) {
						unread.setUnread(community, slug, {
							...state,
							hasUnread: false,
							mentions: 0,
						});
					} else if (!last?.placement) {
						staleChannels = true;
					}
				}

				if (latest) {
					notifications.adoptRead(latest, cursor);
				}

				for (const [ref, control] of feedControls) {
					if (communityOfRef(ref) === community && skeyOf(ref) === slug) {
						control.adoptReadCursor(cursor);
					}
				}

				for (const load of threadLoads.values()) {
					const unreadThread = load
						.peek?.()
						?.some(
							(entry) =>
								entry.viewer.hasUnread &&
								communityOfRef(entry.space) === community &&
								skeyOf(entry.space) === slug,
						);

					if (unreadThread) staleThreads.add(load);
				}
			}
		});

		for (const load of staleThreads) void load.refresh();

		if (staleChannels) void unread.loadUnread(community);
	};

	source.subscribe((event) => {
		if (event.$type === "readCursorEvent") {
			applyReadCursors(event.community, event.cursors);
		}
	});
};
