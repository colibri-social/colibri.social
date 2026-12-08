import type { MessageView, SpaceRef } from "@colibri-social/sdk";
import type { HideMessagesWindow } from "@colibri-social/sdk/spaces";
import { asDatetime } from "./refs";

type MessageList = { space: SpaceRef; messages: MessageView[] };

type HiddenMessage = { space: SpaceRef; message: MessageView };

const HOUR = 60 * 60 * 1000;

const WINDOW_MS: Record<HideMessagesWindow, number> = {
	lastHour: HOUR,
	lastDay: 24 * HOUR,
	lastWeek: 7 * 24 * HOUR,
	all: Number.POSITIVE_INFINITY,
};

export const withHiddenLabel = (
	message: MessageView,
	src: string,
	hidden: boolean,
): MessageView => {
	const others = message.labels.filter((label) => label.val !== "hidden");

	const label = {
		src,
		val: "hidden",
		createdAt: asDatetime(Date.now()),
	} as MessageView["labels"][number];

	return { ...message, labels: hidden ? [...others, label] : others };
};

export const hideAuthorMessages = (
	lists: MessageList[],
	input: { subject: string; window: HideMessagesWindow; src: string },
): HiddenMessage[] => {
	const since = Date.now() - WINDOW_MS[input.window];
	const hidden: HiddenMessage[] = [];

	for (const { space, messages } of lists) {
		for (const [index, message] of messages.entries()) {
			if (message.author.did !== input.subject) continue;
			if (Date.parse(message.createdAt) < since) continue;
			if (message.labels.some((label) => label.val === "hidden")) continue;

			const next = withHiddenLabel(message, input.src, true);

			messages[index] = next;
			hidden.push({ space, message: next });
		}
	}

	return hidden;
};
