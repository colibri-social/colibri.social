import type { SpaceRef } from "@colibri-social/sdk";
import type { ChannelData } from "../types";
import { createFeedControl } from "./controls";
import type { ChannelDeps } from "./deps";
import { createFeedHistory } from "./history";
import { createFeedLive } from "./live";
import { createMessageTools } from "./message-tools";
import { createFeedPaging } from "./paging";
import { createFeedPending } from "./pending";
import { createFeedRead } from "./read";
import { createFeedSend } from "./send";
import { createFeedState } from "./state";
import { createFeedWindow } from "./window";

export const createChannelFeeds = (deps: ChannelDeps) => {
	const { channels, feedControls } = deps.core;

	return (ref: SpaceRef): ChannelData => {
		const existing = channels.get(ref);

		if (existing) {
			feedControls.get(ref)?.ensureOpen();

			return existing;
		}

		const state = createFeedState(ref, deps);
		const read = createFeedRead(state, deps);
		const pending = createFeedPending(state, deps, (rkey) => send.remove(rkey));
		const window = createFeedWindow(state, deps, pending.upsert, read);
		const painted = window.paintFromMemory();
		const paging = createFeedPaging(state, deps);
		const history = createFeedHistory(state, deps);
		const live = createFeedLive(state, deps, pending, read);

		live.listenOutbox();
		live.listenMessages();
		live.listenTyping();

		const send = createFeedSend(state, deps, pending);

		const tools = createMessageTools(state, deps, pending, live.applyReaction);

		const data: ChannelData = {
			channel: ref,
			messages: state.shownMessages,
			pending: state.pending,
			ready: state.ready,
			confirmed: state.confirmed,
			loadError: state.openError,
			reload: window.reload,
			hasOlder: () => !!state.cursor(),
			hasNewer: () => !!state.gap(),
			loadingNewer: state.loadingNewer,
			loadNewer: paging.loadNewer,
			jumpToLatest: paging.jumpToLatest,
			loadAround: paging.loadAround,
			loadingOlder: state.loadingOlder,
			loadOlder: paging.loadOlder,
			unreadAfter: state.unreadAfter,
			enter: read.enter,
			threads: state.threads,
			detach: tools.detach,
			attach: tools.attach,
			createThread: tools.createThread,
			typing: state.typingSet,
			send: send.send,
			retry: send.retry,
			discard: send.discard,
			edit: send.edit,
			remove: send.remove,
			setHidden: tools.setHidden,
			setSuppressedEmbeds: tools.setSuppressedEmbeds,
			react: tools.react,
			markRead: read.markRead,
			clearUnreadMarker: () => state.setUnreadAfter(undefined),
		};

		deps.writes.typingStops.set(ref, live.stopTyping);
		channels.set(ref, data);
		state.onSettled = () => void history.applyIfShown();

		feedControls.set(
			ref,
			createFeedControl(state, deps, window, read, history),
		);

		if (painted === "continuous") void history.apply();
		else window.openFeed();

		return data;
	};
};
