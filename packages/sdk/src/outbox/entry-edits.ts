import { createLogger, nextTid } from "@colibri-social/lib";
import type { AttachmentView } from "../types.js";
import { staleKey, withMovedKey } from "./policy.js";
import type { OutboxStore } from "./store.js";
import type { OutboxEntry } from "./types.js";

const log = createLogger("outbox");

export const storeAttachment = (
	store: OutboxStore,
	now: () => number,
	seq: number,
	index: number,
	attachment: AttachmentView,
) => {
	const current = store.find(seq);

	if (current?.op.t !== "send") return;

	const files = current.op.files.slice();
	const file = files[index];

	if (!file) return;

	files[index] = { ...file, attachment, uploadedAt: now() };
	store.replace({ ...current, op: { ...current.op, files } }, false);
};

export const withFreshKey = async (
	store: OutboxStore,
	now: () => number,
	entry: OutboxEntry,
): Promise<OutboxEntry> => {
	const op = entry.op;

	if (op.t !== "send" || !staleKey(entry, op.rkey, now())) return entry;

	const from = op.rkey;
	const to = nextTid();
	const before = store.entries();

	const after = before.map((item) => {
		const moved = withMovedKey(item.op, op.channel, from, to);

		return moved === item.op ? item : { ...item, op: moved };
	});

	store.set(after);

	const current = store.find(entry.seq) ?? {
		...entry,
		op: { ...op, rkey: to },
	};

	log.info("gave a queued message a fresh key");
	store.emit({ type: "rekeyed", entry: current, from });

	await Promise.all(
		after
			.filter((item, index) => item !== before[index])
			.map((item) => store.save(item)),
	);

	return current;
};

export const markTried = (store: OutboxStore, entry: OutboxEntry) => {
	if (entry.op.t !== "send") return entry;
	if (entry.tried && !entry.needsFreshKey) return entry;

	const { needsFreshKey: _needsFreshKey, ...rest } = entry;
	const tried: OutboxEntry = { ...rest, tried: true };

	store.replace(tried);

	return tried;
};
