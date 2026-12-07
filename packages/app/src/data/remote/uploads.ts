import { ColibriError } from "@colibri-social/lib";
import type { AttachmentView } from "@colibri-social/sdk";
import type { BlobRef, Records } from "@colibri-social/sdk/records";
import { throttleToFrames } from "../../auth/upload-progress";
import { withoutNegativeDiscardPadding } from "../discard-padding";
import { measureMedia } from "../media-size";
import { optimized } from "../optimize/jobs";
import { fitWithin, isOptimizable, MAX_VIDEO_EDGE } from "../optimize/rules";
import type { UploadOptions } from "../source";

export type Attached = {
	blob: BlobRef;
	name?: string;
	width?: number;
	height?: number;
	spoiler?: boolean;
	alt?: string;
};

export const createUploads = () => {
	const byUrl = new Map<string, Attached>();

	return {
		remember: (url: string, attached: Attached) => byUrl.set(url, attached),
		resolve: (attachments: readonly AttachmentView[] | undefined) =>
			(attachments ?? []).map((attachment) => {
				const known = byUrl.get(attachment.url);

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
			}),
		blobFor: (url: string) => byUrl.get(url)?.blob,
	};
};

export type Uploads = ReturnType<typeof createUploads>;

export const downloadAttachment = async (
	attachment: AttachmentView,
	position: number,
) => {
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

const OPTIMIZE_SHARE = 0.5;

const measureUpload = async (
	picked: File,
	file: File,
	url: string,
	mimeType: string,
) => {
	const measured = await measureMedia(file, url, mimeType);

	if (measured || file === picked || !mimeType.startsWith("video/")) {
		return measured;
	}

	const originalUrl = URL.createObjectURL(picked);

	try {
		const original = await measureMedia(picked, originalUrl, picked.type);

		return original && fitWithin(original, MAX_VIDEO_EDGE);
	} finally {
		URL.revokeObjectURL(originalUrl);
	}
};

const forwardOnly = (onProgress: (fraction: number) => void) => {
	let last = -1;

	return (fraction: number) => {
		if (fraction <= last) return;

		last = fraction;
		onProgress(fraction);
	};
};

export const createBlobUpload = (deps: {
	records: Records;
	uploads: Uploads;
	uploadLimit: () => number;
}) => {
	const uploadBlob = async (
		picked: File,
		options?: UploadOptions,
	): Promise<AttachmentView> => {
		const optimizable =
			options?.destination !== "repo" && isOptimizable(picked.type);

		const share = optimizable ? OPTIMIZE_SHARE : 0;
		const report = options?.onProgress && forwardOnly(options.onProgress);

		report?.(0);

		const ready = optimizable
			? await optimized(picked, (fraction) => report?.(fraction * share))
			: picked;

		if (ready.size > deps.uploadLimit()) {
			throw new ColibriError({
				code: "FileTooLarge",
				method: "repo.uploadBlob",
			});
		}

		const file = await withoutNegativeDiscardPadding(ready);

		const progress = throttleToFrames(
			report && ((fraction) => report(share + fraction * (1 - share))),
		);

		report?.(share);

		const upload =
			options?.destination === "repo"
				? deps.records.repo.upload
				: deps.records.upload;

		const blob = await upload(file, {
			space: options?.space,
			signal: options?.signal,
			onProgress: progress.report,
		}).finally(progress.stop);

		report?.(1);

		const url = URL.createObjectURL(file);
		const mimeType = blob.mimeType || file.type;
		const dimensions = await measureUpload(picked, file, url, mimeType);

		deps.uploads.remember(url, { blob, name: file.name, ...dimensions });

		return {
			url: url as AttachmentView["url"],
			name: file.name,
			mimeType,
			size: blob.size ?? file.size,
			...dimensions,
		};
	};

	return uploadBlob;
};
