import {
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import type { Records } from "../records/records.js";
import type { Transport } from "../transport.js";
import type { AttachmentView, SpaceRef } from "../types.js";
import { AttachmentRegistry } from "./attachments.js";

/**
 * The pixel size of an image or video.
 */
export type Dimensions = { width: number; height: number };

/**
 * Options for `uploads.attach()`.
 */
export type AttachOptions = {
	/**
	 * The Space the file is for. Decides where the blob is stored.
	 */
	space?: SpaceRef;
	/**
	 * Stores the blob in the account's public repository, such as for a profile
	 * picture.
	 */
	destination?: "repo";
	/**
	 * The file name to show. Defaults to the file's own name.
	 */
	name?: string;
	signal?: AbortSignal;
	/**
	 * Receives upload progress from 0 to 1.
	 */
	onProgress?: (fraction: number) => void;
	/**
	 * Reads the pixel size of an image or video, so clients can reserve its
	 * space before it loads. Without it, attachments carry no size.
	 */
	measure?: (
		file: Blob,
		url: string,
		mimeType: string,
	) => Promise<Dimensions | undefined>;
};

/**
 * Options for `new Uploads()`.
 */
export type UploadsOptions = {
	transport: Transport;
	records: Records;
	/**
	 * Remembers each upload. Share it with `Messages`.
	 */
	attachments?: AttachmentRegistry;
};

const log = createLogger("uploads");

/**
 * The most attachments one message can carry.
 */
export const MAX_ATTACHMENTS = 10;
/**
 * The largest attachment Colibri accepts, 75 MiB, whatever the PDS allows.
 */
export const MAX_ATTACHMENT_BYTES = 75 * 1024 * 1024;

/**
 * Returns the smaller of the PDS's blob limit and `MAX_ATTACHMENT_BYTES`.
 * A missing or invalid PDS limit counts as no limit.
 */
export const effectiveUploadLimit = (blobUploadLimit: unknown): number => {
	return typeof blobUploadLimit === "number" &&
		Number.isSafeInteger(blobUploadLimit) &&
		blobUploadLimit > 0
		? Math.min(blobUploadLimit, MAX_ATTACHMENT_BYTES)
		: MAX_ATTACHMENT_BYTES;
};

const nameOf = (file: Blob, fallback: string | undefined) => {
	return fallback ?? (file as Partial<File>).name ?? "attachment";
};

/**
 * Stores files as blobs and returns attachment views for messages.
 */
export class Uploads {
	private transport: Transport;
	private records: Records;
	private serverLimit: unknown;

	/**
	 * The registry each upload is remembered in.
	 */
	readonly attachments: AttachmentRegistry;

	constructor(options: UploadsOptions) {
		this.transport = options.transport;
		this.records = options.records;
		this.attachments = options.attachments ?? new AttachmentRegistry();
	}

	/**
	 * The largest file the account can attach, in bytes. Until `refreshLimit`
	 * has read the PDS's limit, this is `MAX_ATTACHMENT_BYTES`.
	 */
	limit = (): number => {
		return effectiveUploadLimit(this.serverLimit);
	};

	/**
	 * Reads the PDS's blob limit. A failure is logged and the previous limit
	 * kept.
	 *
	 * @returns The new value of `limit()`.
	 */
	refreshLimit = async (): Promise<number> => {
		try {
			const description = await this.transport.pdsQuery<{
				blobUploadLimit?: unknown;
			}>("com.atproto.server.describeServer");

			this.serverLimit = description.blobUploadLimit;
		} catch (thrown) {
			log.warn("could not read the upload limit", {
				code: classifyThrown(thrown).code,
			});
		}

		return this.limit();
	};

	/**
	 * Uploads a file and returns an attachment view for `messages.send()`.
	 *
	 * In a browser, the view's `url` is an object URL of the file, so it can be
	 * shown before the message is sent.
	 *
	 * @throws `ColibriError` with code `FileTooLarge` when the file is over
	 * `limit()`.
	 */
	attach = async (
		file: Blob,
		options: AttachOptions = {},
	): Promise<AttachmentView> => {
		if (file.size > this.limit()) {
			throw new ColibriError({
				code: "FileTooLarge",
				method: "repo.uploadBlob",
			});
		}

		const upload =
			options.destination === "repo"
				? this.records.repo.upload
				: this.records.upload;

		const blob = await upload(file, {
			space: options.space,
			signal: options.signal,
			onProgress: options.onProgress,
		});

		const name = nameOf(file, options.name);
		const url = URL.createObjectURL(file);
		const mimeType = blob.mimeType || file.type;
		const dimensions = await options.measure?.(file, url, mimeType);

		this.attachments.remember(url, { blob, name, ...dimensions });

		return {
			url: url as AttachmentView["url"],
			name,
			mimeType,
			size: blob.size ?? file.size,
			...dimensions,
		};
	};
}
