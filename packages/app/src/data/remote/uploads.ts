import type { AttachmentView } from "@colibri-social/sdk";
import type { Uploads } from "@colibri-social/sdk/uploads";
import { throttleToFrames } from "../../auth/upload-progress";
import { withoutNegativeDiscardPadding } from "../discard-padding";
import { measureMedia } from "../media-size";
import { optimized } from "../optimize/jobs";
import { fitWithin, isOptimizable, MAX_VIDEO_EDGE } from "../optimize/rules";
import type { UploadOptions } from "../source";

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

export const createBlobUpload = (uploads: Uploads) => {
	return async (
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

		const file = await withoutNegativeDiscardPadding(ready);

		const progress = throttleToFrames(
			report && ((fraction) => report(share + fraction * (1 - share))),
		);

		report?.(share);

		const attachment = await uploads
			.attach(file, {
				space: options?.space,
				destination: options?.destination,
				signal: options?.signal,
				onProgress: progress.report,
				measure: (_blob, url, mimeType) =>
					measureUpload(picked, file, url, mimeType),
			})
			.finally(progress.stop);

		report?.(1);

		return attachment;
	};
};
