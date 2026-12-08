/**
 * The request header that links an upload to the progress callback
 * `registerUpload` returned an ID for.
 */
export const UPLOAD_ID_HEADER = "x-colibri-upload-id";

/**
 * Receives upload progress from 0 to 1.
 */
export type ProgressCallback = (fraction: number) => void;

const callbacks = new Map<string, ProgressCallback>();
let nextId = 0;

/**
 * Registers a progress callback for an upload.
 *
 * A custom `fetch` reads the ID from the `x-colibri-upload-id` header and
 * looks the callback up with `progressCallbackFor`. Call `release` once the
 * upload ends.
 */
export const registerUpload = (onProgress: ProgressCallback) => {
	nextId += 1;

	const id = String(nextId);

	callbacks.set(id, onProgress);

	return {
		id,
		release: () => {
			callbacks.delete(id);
		},
	};
};

/**
 * Returns the callback registered under this upload ID, if it's still
 * registered.
 */
export const progressCallbackFor = (id: string) => {
	return callbacks.get(id);
};
