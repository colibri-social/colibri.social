import { createEffect, onCleanup } from "solid-js";
import {
	createMessageContextTargets,
	type MessageContextTargets,
} from "./message-context-targets";
import {
	createMessageActions,
	type MessageActions,
} from "./message-item-actions";
import {
	createMessageLinkPreviews,
	type MessageLinkPreviews,
} from "./message-item-link-previews";
import { createMessageLinks, type MessageLinks } from "./message-item-links";
import {
	createMessageReactions,
	type MessageReactions,
} from "./message-item-reactions";
import {
	createMessageItemState,
	type MessageItemProps,
	type MessageItemState,
} from "./message-item-state";

export type MessageItemParts = {
	state: MessageItemState;
	targets: MessageContextTargets;
	links: MessageLinks;
	reactions: MessageReactions;
	actions: MessageActions;
	previews: MessageLinkPreviews;
};

export const createMessageItemParts = (
	props: MessageItemProps,
): MessageItemParts => {
	const state = createMessageItemState(props);
	const targets = createMessageContextTargets(state.chat);
	const links = createMessageLinks(state);
	const reactions = createMessageReactions(state, targets.row);
	const actions = createMessageActions(state, links);
	const previews = createMessageLinkPreviews(state, links);

	createEffect(() => {
		const seenTarget = targets.row();
		const rkey = state.message().rkey;
		const observe = state.chat.observeSeen;

		if (!seenTarget || !rkey || !state.sent() || !observe) return;
		if (!state.chat.isUnseen?.(rkey)) return;

		onCleanup(observe(seenTarget, rkey));
	});

	return { state, targets, links, reactions, actions, previews };
};
