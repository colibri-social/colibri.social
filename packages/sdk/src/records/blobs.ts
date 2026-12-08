import { ColibriError } from "@colibri-social/lib";

/**
 * A stored blob, as records reference it.
 */
export type BlobRef = {
	$type: "blob";
	ref: { $link: string };
	mimeType: string;
	size: number;
};

/**
 * Options for blob uploads.
 */
export type UploadOptions = {
	/**
	 * The Space the blob belongs to. Decides where the blob is stored.
	 */
	space?: string;
	signal?: AbortSignal;
	/**
	 * Receives upload progress from 0 to 1.
	 */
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

/**
 * Turns a file into a raw XRPC body, with its type as the encoding.
 */
export const rawOf = (file: Blob) => {
	return { data: file, encoding: file.type || "application/octet-stream" };
};

/**
 * Turns a server's size rejection into a `ServerFileTooLarge` error and
 * returns other errors as they are.
 */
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
