import type { KvStore } from "@colibri-social/lib";
import type { OutboxEntry, OutboxQueue } from "./types.js";

/**
 * Options for `kvQueue()`.
 */
export type KvQueueOptions = {
	/**
	 * Keeps the writes of different accounts apart, such as the account's DID.
	 */
	owner: string;
	/**
	 * The key-value store from `@colibri-social/lib` that holds the writes.
	 */
	kv: KvStore;
	/**
	 * The table name. Defaults to `entries`.
	 */
	table?: string;
};

const keyFor = (owner: string, seq: number) => {
	return `${owner}|${String(seq).padStart(16, "0")}`;
};

const withoutSessionUploads = (entry: OutboxEntry): OutboxEntry => {
	return entry.op.t === "send"
		? {
				...entry,
				op: {
					...entry.op,
					files: entry.op.files.map(
						({ attachment: _attachment, ...file }) => file,
					),
				},
			}
		: entry;
};

/**
 * A queue that stores nothing, so writes last only as long as the `Outbox`.
 */
export const memoryQueue = (): OutboxQueue => {
	return {
		load: async () => [],
		put: async () => {},
		remove: async () => {},
	};
};

/**
 * A queue that keeps writes in a key-value store, so they survive a restart.
 *
 * Uploads are stored as the files themselves, and each file is uploaded
 * again after a restart.
 */
export const kvQueue = (options: KvQueueOptions): OutboxQueue => {
	const { owner, kv } = options;
	const table = options.table ?? "entries";
	const prefix = `${owner}|`;

	return {
		load: async () =>
			(await kv.values<OutboxEntry>(table, prefix)).map(withoutSessionUploads),
		put: (entry) =>
			kv.put(table, keyFor(owner, entry.seq), withoutSessionUploads(entry)),
		remove: (seq) => kv.remove(table, keyFor(owner, seq)),
	};
};
