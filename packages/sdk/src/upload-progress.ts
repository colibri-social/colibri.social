export const UPLOAD_ID_HEADER = "x-colibri-upload-id";

export type ProgressCallback = (fraction: number) => void;

const callbacks = new Map<string, ProgressCallback>();
let nextId = 0;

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

export const progressCallbackFor = (id: string) => {
	return callbacks.get(id);
};
