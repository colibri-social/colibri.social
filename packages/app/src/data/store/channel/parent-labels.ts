import { isVisibleParent } from "@colibri-social/lib";
import type { MessageView } from "@colibri-social/sdk";

export type MessageLabels = MessageView["labels"];

type Subject = { did: string; rkey: string };

const sameLabels = (left: MessageLabels, right: MessageLabels) => {
	return (
		left.length === right.length &&
		left.every((label, index) => {
			return label.val === right[index]?.val && label.src === right[index]?.src;
		})
	);
};

export const withParentLabels = (
	list: readonly MessageView[],
	subject: Subject,
	update: (labels: MessageLabels) => MessageLabels,
): readonly MessageView[] => {
	let changed = false;

	const next = list.map((message) => {
		const { parent } = message;

		if (!parent || !isVisibleParent(parent)) return message;
		if (parent.rkey !== subject.rkey) return message;
		if (parent.author.did !== subject.did) return message;

		const labels = update(parent.labels);

		if (sameLabels(parent.labels, labels)) return message;

		changed = true;

		return { ...message, parent: { ...parent, labels } };
	});

	return changed ? next : list;
};
