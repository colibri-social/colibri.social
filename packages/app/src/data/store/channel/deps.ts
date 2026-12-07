import type { MessageView, SpaceRef } from "@colibri-social/sdk";
import type { createJumpRequests } from "../../jump";
import type { createNotificationStore } from "../../notifications";
import type { StoreCore } from "../core";
import type { OwnReactions } from "../own-reactions";
import type { Summaries } from "../summaries";
import type { Threads } from "../threads";
import type { UnreadStore } from "../unread";
import type { Writes } from "../writes";

type MessagePage = { items: MessageView[]; cursor?: string };

export type ChannelDeps = {
	core: StoreCore;
	writes: Writes;
	ownReactions: OwnReactions;
	summaries: Summaries;
	unread: UnreadStore;
	threads: Threads;
	notifications: ReturnType<typeof createNotificationStore>;
	jumps: ReturnType<typeof createJumpRequests>;
	touchFeed: (ref: SpaceRef) => void;
	newestSince: (ref: SpaceRef, newestKnown?: string) => Promise<MessagePage>;
};
