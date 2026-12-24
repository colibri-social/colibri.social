import type {
	EditMessageInput,
	ForwardInput,
	MessageTarget,
	ReactInput,
	SendMessageInput,
} from "../messages/types.js";
import type {
	AttachmentView,
	Did,
	Facet,
	MessageView,
	ReactionEmojiRef,
	SpaceRef,
} from "../types.js";

/**
 * A file waiting to be uploaded with a send.
 */
export type QueuedFile = {
	file: File;
	spoiler?: boolean;
	alt?: string;
	/**
	 * The upload of this file, once it's done.
	 */
	attachment?: AttachmentView;
	/**
	 * When the upload finished, in milliseconds.
	 */
	uploadedAt?: number;
};

/**
 * A write the outbox can run. `t` names the kind.
 */
export type OutboxOp =
	| {
			t: "send";
			channel: SpaceRef;
			rkey: string;
			text: string;
			facets?: Facet[];
			parent?: string;
			parentAuthor?: Did;
			attachments?: AttachmentView[];
			suppressedEmbeds?: string[];
			files: QueuedFile[];
	  }
	| {
			t: "edit";
			channel: SpaceRef;
			rkey: string;
			text: string;
			facets?: Facet[];
			suppressedEmbeds?: string[];
	  }
	| { t: "delete"; channel: SpaceRef; rkey: string }
	| {
			t: "react";
			channel: SpaceRef;
			rkey: string;
			emoji: string;
			customEmoji?: ReactionEmojiRef;
			add: boolean;
			author: Did;
			reaction?: string;
	  }
	| {
			t: "forward";
			from: SpaceRef;
			rkey: string;
			to: SpaceRef;
			text?: string;
			facets?: Facet[];
			forwardRkey: string;
			message?: MessageView;
	  }
	| { t: "deleteThread"; thread: SpaceRef };

/**
 * A queued write.
 */
export type OutboxEntry = {
	/**
	 * Identifies the entry. Pass it to `retry` and `discard`.
	 */
	seq: number;
	op: OutboxOp;
	createdAt: number;
	/**
	 * Failed tries since the write was queued or retried.
	 */
	attempts: number;
	/**
	 * Whether a send has been tried at least once.
	 */
	tried?: boolean;
	/**
	 * Whether a try of a send ended without a clear answer, so the message may
	 * have landed. `retry` then keeps the record key to avoid a duplicate.
	 */
	uncertain?: boolean;
	/**
	 * Whether the next try of a send uses a new record key.
	 */
	needsFreshKey?: boolean;
	/**
	 * Whether a send failed for good and waits for `retry` or `discard`.
	 */
	failed?: boolean;
	failure?: string;
};

/**
 * Returned by `enqueue`. `settled` resolves when the write lands or is
 * discarded, and rejects when it fails for good.
 */
export type OutboxTicket = { seq: number; settled: Promise<OutboxResult> };

/**
 * The message view a send, edit or forward produced.
 */
export type OutboxResult = { message?: MessageView };

/**
 * Reports what happened to a queued write.
 *
 * `rekeyed` means a send got a new record key, and `landedAfterDiscard`
 * means a discarded write reached the server anyway.
 */
export type OutboxEvent =
	| {
			type: "progress";
			entry: OutboxEntry;
			file: number;
			fraction: number;
			failed?: boolean;
	  }
	| { type: "rekeyed"; entry: OutboxEntry; from: string }
	| { type: "sent"; entry: OutboxEntry; message?: MessageView }
	| { type: "failed"; entry: OutboxEntry; code: string }
	| { type: "dropped"; entry: OutboxEntry }
	| { type: "landedAfterDiscard"; entry: OutboxEntry; message?: MessageView };

/**
 * The calls the outbox runs writes with.
 */
export type OutboxTarget = {
	sendMessage: (input: SendMessageInput) => Promise<MessageView>;
	editMessage: (input: EditMessageInput) => Promise<MessageView>;
	deleteMessage: (input: MessageTarget) => Promise<void>;
	react: (input: ReactInput) => Promise<void>;
	forwardMessage: (input: ForwardInput) => Promise<MessageView>;
	deleteThread: (input: { thread: SpaceRef }) => Promise<void>;
	uploadBlob: (
		file: File,
		options: { space?: SpaceRef; onProgress?: (fraction: number) => void },
	) => Promise<AttachmentView>;
};

/**
 * Storage for queued writes. See `memoryQueue` and `kvQueue`.
 */
export type OutboxQueue = {
	load: () => Promise<OutboxEntry[]>;
	put: (entry: OutboxEntry) => Promise<void>;
	remove: (seq: number) => Promise<void>;
};
