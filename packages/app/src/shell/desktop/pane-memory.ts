import type { RememberedPane } from "../../data/store/types";
import type { ChatLayer, ThreadDraftLayer, ThreadLayer } from "../layers";

type PaneLayer = ThreadLayer | ThreadDraftLayer;

export const rememberedPaneOf = (
	chat: ChatLayer,
	pane: PaneLayer | undefined,
): RememberedPane | undefined => {
	if (!pane || pane.space !== chat.space) return undefined;

	if (pane.kind === "threadDraft") {
		return {
			kind: "threadDraft",
			chat: chat.channel,
			channel: pane.channel,
			channelType: pane.channelType,
			anchor: pane.anchor,
		};
	}

	return {
		kind: "thread",
		chat: chat.channel,
		channel: pane.channel,
		thread: pane.thread,
		channelType: pane.channelType,
		presentation: pane.presentation,
	};
};

export const paneLayerOf = (
	space: string,
	remembered: RememberedPane,
): PaneLayer => {
	const target = {
		space,
		channel: remembered.channel,
		...(remembered.channelType ? { channelType: remembered.channelType } : {}),
	};

	if (remembered.kind === "threadDraft") {
		return {
			kind: "threadDraft",
			...target,
			...(remembered.anchor ? { anchor: remembered.anchor } : {}),
		};
	}

	return {
		kind: "thread",
		...target,
		thread: remembered.thread,
		...(remembered.presentation
			? { presentation: remembered.presentation }
			: {}),
	};
};
