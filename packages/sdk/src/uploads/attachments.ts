import { ColibriError } from "@colibri-social/lib";
import type { BlobRef } from "../records/blobs.js";
import type { AttachmentView } from "../types.js";

/**
 * What a message record needs to reference an uploaded file.
 */
export type Attached = {
	blob: BlobRef;
	name?: string;
	width?: number;
	height?: number;
	spoiler?: boolean;
	alt?: string;
};

/**
 * Maps the URL of each attachment view to the blob it was uploaded as.
 */
export class AttachmentRegistry {
	private byUrl = new Map<string, Attached>();

	/**
	 * Records the blob behind an attachment view's URL.
	 */
	remember = (url: string, attached: Attached) => {
		this.byUrl.set(url, attached);
	};

	/**
	 * Looks up the blobs behind attachment views, keeping each view's spoiler and
	 * alt text.
	 *
	 * @throws `ColibriError` with code `UploadFailed` for a URL the registry
	 * doesn't know.
	 */
	resolve = (
		attachments: readonly AttachmentView[] | undefined,
	): Attached[] => {
		return (attachments ?? []).map((attachment) => {
			const known = this.byUrl.get(attachment.url);

			if (!known) {
				throw new ColibriError({
					code: "UploadFailed",
					method: "message.attachments",
				});
			}

			return {
				...known,
				...(attachment.spoiler ? { spoiler: true } : {}),
				...(attachment.alt ? { alt: attachment.alt } : {}),
			};
		});
	};

	/**
	 * Returns the blob behind an attachment view's URL.
	 */
	blobFor = (url: string): BlobRef | undefined => {
		return this.byUrl.get(url)?.blob;
	};
}

/**
 * Downloads an attachment as a `File`.
 *
 * @param position The attachment's index, used to name a file without a name.
 * @throws `ColibriError` with code `UploadFailed` when the download fails.
 */
export const downloadAttachment = async (
	attachment: AttachmentView,
	position: number,
): Promise<File> => {
	const response = await fetch(attachment.url);

	if (!response.ok) {
		throw new ColibriError({
			code: "UploadFailed",
			method: "forward.download",
			status: response.status,
		});
	}

	const body = await response.blob();
	const name = attachment.name ?? `attachment-${position + 1}`;

	return new File([body], name, {
		type: attachment.mimeType || body.type,
	});
};
