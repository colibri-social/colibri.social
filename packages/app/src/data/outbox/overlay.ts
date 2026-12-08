import type { Did, MessageView, SpaceRef } from "@colibri-social/sdk";
import type { OutboxEntry, OutboxOp } from "@colibri-social/sdk/outbox";
import { reactTo } from "../live-tail";

type EditOp = Extract<OutboxOp, { t: "edit" }>;
type ReactOp = Extract<OutboxOp, { t: "react" }>;
type QueuedWrite = { op: EditOp | ReactOp; createdAt: number };

const queuedWritesFor = (
	entries: readonly OutboxEntry[],
	channel: SpaceRef,
): QueuedWrite[] => {
	return entries.flatMap((entry) =>
		(entry.op.t === "edit" || entry.op.t === "react") &&
		entry.op.channel === channel &&
		!entry.failed
			? [{ op: entry.op, createdAt: entry.createdAt }]
			: [],
	);
};

const withEdit = (
	message: MessageView,
	op: EditOp,
	createdAt: number,
): MessageView => {
	const next: MessageView = {
		...message,
		text: op.text,
		updatedAt: new Date(createdAt).toISOString() as MessageView["updatedAt"],
	};

	if (op.facets?.length) next.facets = op.facets;
	else delete next.facets;

	return next;
};

export const applyQueuedWrites = (
	messages: readonly MessageView[],
	entries: readonly OutboxEntry[],
	channel: SpaceRef,
	viewer: Did,
): readonly MessageView[] => {
	const writes = queuedWritesFor(entries, channel);

	if (writes.length === 0) return messages;

	const targets = new Set(writes.map((write) => write.op.rkey));
	let changed = false;

	const next = messages.map((message) => {
		if (!targets.has(message.rkey)) return message;

		let result = message;

		for (const { op, createdAt } of writes) {
			if (op.rkey !== message.rkey) continue;

			result =
				op.t === "edit"
					? withEdit(result, op, createdAt)
					: reactTo(result, {
							emoji: op.emoji,
							customEmoji: op.customEmoji,
							actor: viewer,
							add: op.add,
							viewer,
						});
		}

		if (result !== message) changed = true;

		return result;
	});

	return changed ? next : messages;
};

export const withQueuedWrites = (
	messages: () => readonly MessageView[],
	entries: () => readonly OutboxEntry[],
	channel: SpaceRef,
	viewer: Did,
): (() => readonly MessageView[]) => {
	let lastMessages: readonly MessageView[] | undefined;
	let lastEntries: readonly OutboxEntry[] | undefined;
	let lastResult: readonly MessageView[] = [];

	return () => {
		const currentMessages = messages();
		const currentEntries = entries();

		if (currentMessages === lastMessages && currentEntries === lastEntries) {
			return lastResult;
		}

		lastMessages = currentMessages;
		lastEntries = currentEntries;

		lastResult = applyQueuedWrites(
			currentMessages,
			currentEntries,
			channel,
			viewer,
		);

		return lastResult;
	};
};
