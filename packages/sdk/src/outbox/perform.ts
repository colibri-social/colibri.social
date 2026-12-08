import type { AttachmentView } from "../types.js";
import {
	OUTBOX_BLOB_REF_TTL_MS,
	UPLOAD_CONCURRENCY,
	withAttachment,
} from "./policy.js";
import type {
	OutboxEntry,
	OutboxEvent,
	OutboxOp,
	OutboxTarget,
	QueuedFile,
} from "./types.js";

type SendOp = Extract<OutboxOp, { t: "send" }>;

export type UploadFilesDeps = {
	target: OutboxTarget;
	now: () => number;
	emit: (event: OutboxEvent) => void;
	store: (seq: number, index: number, attachment: AttachmentView) => void;
};

const freshAttachment = (file: QueuedFile, now: number) => {
	return file.attachment &&
		file.uploadedAt !== undefined &&
		now - file.uploadedAt <= OUTBOX_BLOB_REF_TTL_MS
		? file.attachment
		: undefined;
};

const uploadFiles = async (
	deps: UploadFilesDeps,
	entry: OutboxEntry,
	op: SendOp,
): Promise<AttachmentView[]> => {
	const { target, emit } = deps;
	const results = op.files.map((file) => freshAttachment(file, deps.now()));

	const todo = results.flatMap((attachment, index) =>
		attachment ? [] : [index],
	);

	let failure: unknown;
	let next = 0;

	const worker = async () => {
		while (next < todo.length) {
			const index = todo[next++] as number;
			const file = op.files[index] as QueuedFile;

			emit({ type: "progress", entry, file: index, fraction: 0 });

			try {
				const uploaded = await target.uploadBlob(file.file, {
					space: op.channel,
					onProgress: (fraction) =>
						emit({ type: "progress", entry, file: index, fraction }),
				});

				const attachment = withAttachment(file, uploaded);

				results[index] = attachment;
				deps.store(entry.seq, index, attachment);
				emit({ type: "progress", entry, file: index, fraction: 1 });
			} catch (thrown) {
				failure ??= thrown;

				emit({
					type: "progress",
					entry,
					file: index,
					fraction: 0,
					failed: true,
				});
			}
		}
	};

	await Promise.all(
		Array.from({ length: Math.min(UPLOAD_CONCURRENCY, todo.length) }, worker),
	);

	if (failure !== undefined) throw failure;

	return results as AttachmentView[];
};

export const perform = async (deps: UploadFilesDeps, entry: OutboxEntry) => {
	const { target } = deps;
	const op = entry.op;

	switch (op.t) {
		case "send": {
			const uploaded = await uploadFiles(deps, entry, op);

			return target.sendMessage({
				channel: op.channel,
				rkey: op.rkey,
				text: op.text,
				...(op.facets ? { facets: op.facets } : {}),
				...(op.parent ? { parent: op.parent } : {}),
				...(op.parentAuthor ? { parentAuthor: op.parentAuthor } : {}),
				attachments: [...(op.attachments ?? []), ...uploaded],
				...(op.suppressedEmbeds?.length
					? { suppressedEmbeds: op.suppressedEmbeds }
					: {}),
			});
		}
		case "edit":
			return target.editMessage({
				channel: op.channel,
				rkey: op.rkey,
				text: op.text,
				...(op.facets ? { facets: op.facets } : {}),
				...(op.suppressedEmbeds
					? { suppressedEmbeds: op.suppressedEmbeds }
					: {}),
			});
		case "delete":
			await target.deleteMessage({ channel: op.channel, rkey: op.rkey });

			return undefined;
		case "react":
			await target.react({
				channel: op.channel,
				rkey: op.rkey,
				emoji: op.emoji,
				...(op.customEmoji ? { customEmoji: op.customEmoji } : {}),
				add: op.add,
				author: op.author,
				...(op.reaction ? { reaction: op.reaction } : {}),
			});

			return undefined;
		case "forward":
			return target.forwardMessage({
				from: op.from,
				rkey: op.rkey,
				to: op.to,
				...(op.text !== undefined ? { text: op.text } : {}),
				...(op.facets?.length ? { facets: op.facets } : {}),
				forwardRkey: op.forwardRkey,
				...(op.message ? { message: op.message } : {}),
			});
		case "deleteThread":
			await target.deleteThread({ thread: op.thread });

			return undefined;
	}
};
