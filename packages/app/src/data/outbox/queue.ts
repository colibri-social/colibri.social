import { createKvStore, createLogger, type KvStore } from "@colibri-social/lib";
import { kvQueue, type OutboxQueue } from "@colibri-social/sdk/outbox";

const log = createLogger("outbox");

const OUTBOX_DB_NAME = "colibri-app-outbox";
const OUTBOX_DB_VERSION = 1;
const ENTRIES = "entries";

let shared: KvStore | undefined;

const sharedOutboxStore = () => {
	shared ??= createKvStore({
		name: OUTBOX_DB_NAME,
		version: OUTBOX_DB_VERSION,
		stores: [ENTRIES],
		onFailure: (error) =>
			log.warn("unsent messages can't be kept on this device", {
				code: error.code,
			}),
	});

	return shared;
};

export const createOutboxQueue = (options: {
	owner: string;
	kv?: KvStore;
}): OutboxQueue => {
	return kvQueue({
		owner: options.owner,
		kv: options.kv ?? sharedOutboxStore(),
		table: ENTRIES,
	});
};
