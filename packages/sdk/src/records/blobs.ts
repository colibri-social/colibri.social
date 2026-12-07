import { ColibriError } from "@colibri-social/lib";

export type BlobRef = {
	$type: "blob";
	ref: { $link: string };
	mimeType: string;
	size: number;
};

export type UploadOptions = {
	space?: string;
	signal?: AbortSignal;
	onProgress?: (fraction: number) => void;
};

const TOO_LARGE_ENVELOPE_CODES = new Set(["PayloadTooLarge", "BlobTooLarge"]);

const isBlobRejectedAsTooLarge = (error: unknown): error is ColibriError => {
	if (!(error instanceof ColibriError)) return false;
	if (error.status === 413) return true;

	const unknownCode = error.context.unknownCode;

	return (
		typeof unknownCode === "string" && TOO_LARGE_ENVELOPE_CODES.has(unknownCode)
	);
};

export const rawOf = (file: Blob) => {
	return { data: file, encoding: file.type || "application/octet-stream" };
};

export const tooLargeOf = (error: unknown, method: string, size: number) => {
	if (!isBlobRejectedAsTooLarge(error)) return error;

	return new ColibriError({
		code: "ServerFileTooLarge",
		status: error.status,
		method,
		serverMessage: error.serverMessage,
		context: { size },
		cause: error,
	});
};
