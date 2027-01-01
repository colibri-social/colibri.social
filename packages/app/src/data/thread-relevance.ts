import type { ThreadView } from "@colibri-social/sdk";

export type ThreadRelevance = {
	mentions: number;
	repliedTo: boolean;
	viewer?: string;
	left?: boolean;
};

const anchorAuthorOf = (thread: ThreadView): string | undefined => {
	const message = thread.anchorMessage;

	if (message && "author" in message) return message.author.did;

	return thread.anchor?.did;
};

export const isJoinedThread = (
	thread: ThreadView,
	relevance: ThreadRelevance,
) => {
	if (relevance.left && !thread.viewer.following) return false;

	return (
		!!thread.viewer.following ||
		relevance.mentions > 0 ||
		relevance.repliedTo ||
		(!!relevance.viewer && anchorAuthorOf(thread) === relevance.viewer)
	);
};
