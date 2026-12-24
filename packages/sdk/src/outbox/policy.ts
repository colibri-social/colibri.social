import {
	type ColibriError,
	type ColibriErrorCode,
	retryability,
	tidMillis,
} from "@colibri-social/lib";
import type { AttachmentView, SpaceRef } from "../types.js";
import type { OutboxEntry, OutboxOp, QueuedFile } from "./types.js";

/**
 * Tries per write before it fails for good.
 */
export const OUTBOX_MAX_ATTEMPTS = 8;
/**
 * The most file data the queue holds across all sends, 256 MiB.
 */
export const OUTBOX_MAX_QUEUED_BYTES = 256 * 1024 * 1024;
/**
 * How long an uploaded blob is reused before a retry uploads the file again.
 */
export const OUTBOX_BLOB_REF_TTL_MS = 10 * 60 * 1000;
/**
 * How old the record key of a never-tried send can be before it gets a new
 * one, so a late message doesn't sort above messages sent in the meantime.
 */
export const OUTBOX_UNSENT_KEY_MAX_AGE_MS = 60 * 1000;
export const UPLOAD_CONCURRENCY = 3;

const OUTBOX_RETRY_BASE_MS = 2_000;
const OUTBOX_RETRY_MAX_MS = 60_000;
const OUTBOX_SEND_KEY_MAX_AGE_MS = 23 * 60 * 60 * 1000;

export const outboxBackoff = (attempts: number, random: () => number) => {
	return (
		Math.min(OUTBOX_RETRY_BASE_MS * 2 ** (attempts - 1), OUTBOX_RETRY_MAX_MS) *
		(0.8 + random() * 0.4)
	);
};

const SESSION_REJECTIONS = new Set<ColibriErrorCode>([
	"AuthRequired",
	"ExpiredToken",
	"InvalidToken",
]);

export const worthAnotherTry = (error: ColibriError) => {
	return retryability(error) === "retry" || SESSION_REJECTIONS.has(error.code);
};

export const mayHaveLanded = (error: ColibriError) => {
	return error.code !== "RateLimited" && retryability(error) === "retry";
};

const isRemoval = (op: OutboxOp) => {
	return (
		op.t === "delete" ||
		op.t === "deleteThread" ||
		(op.t === "react" && !op.add)
	);
};

const isCreation = (op: OutboxOp) => {
	return op.t === "send" || op.t === "forward" || (op.t === "react" && op.add);
};

export const landedAnyway = (op: OutboxOp, error: ColibriError) => {
	return (
		error.code === "MalformedResponse" ||
		(isRemoval(op) && error.code.endsWith("NotFound")) ||
		(isCreation(op) && error.code === "AlreadyExists")
	);
};

export const targets = (op: OutboxOp, channel: SpaceRef, rkey: string) => {
	return (
		(op.t === "send" ||
			op.t === "edit" ||
			op.t === "delete" ||
			op.t === "react") &&
		op.channel === channel &&
		op.rkey === rkey
	);
};

export const staleKey = (entry: OutboxEntry, rkey: string, at: number) => {
	if (entry.needsFreshKey) return true;

	const minted = tidMillis(rkey);

	const maxAge = entry.tried
		? OUTBOX_SEND_KEY_MAX_AGE_MS
		: OUTBOX_UNSENT_KEY_MAX_AGE_MS;

	return minted !== undefined && at - minted > maxAge;
};

export const withMovedKey = (
	op: OutboxOp,
	channel: SpaceRef,
	from: string,
	to: string,
): OutboxOp => {
	switch (op.t) {
		case "send":
			if (op.channel !== channel) return op;
			if (op.rkey !== from && op.parent !== from) return op;

			return {
				...op,
				...(op.rkey === from ? { rkey: to } : {}),
				...(op.parent === from ? { parent: to } : {}),
			};
		case "edit":
		case "delete":
		case "react":
			return op.channel === channel && op.rkey === from
				? { ...op, rkey: to }
				: op;
		case "forward":
			return op.from === channel && op.rkey === from ? { ...op, rkey: to } : op;
		case "deleteThread":
			return op;
	}
};

export const bytesOf = (op: OutboxOp) => {
	return op.t === "send"
		? op.files.reduce((total, file) => total + file.file.size, 0)
		: 0;
};

export const withoutUploads = (files: readonly QueuedFile[]): QueuedFile[] => {
	return files.map(({ file, spoiler, alt }) => ({
		file,
		...(spoiler ? { spoiler: true } : {}),
		...(alt ? { alt } : {}),
	}));
};

export const withAttachment = (
	file: QueuedFile,
	uploaded: AttachmentView,
): AttachmentView => {
	return {
		...uploaded,
		...(file.spoiler ? { spoiler: true } : {}),
		...(file.alt ? { alt: file.alt } : {}),
	};
};
