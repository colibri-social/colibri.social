import { classifyThrown, createLogger } from "@colibri-social/lib";
import { type ToastId, toast } from "@colibri-social/ui";
import { describeError } from "../../../data/error-copy";
import { isNativeShell } from "../../../shell/desktop/window-chrome";
import {
	type DownloadProgressHandler,
	progressToast,
} from "./download-progress";
import {
	groupOf,
	type ImageTarget,
	type MediaGroup,
	type MediaTarget,
	mediaFileName,
	NOUNS,
	webUrlOf,
} from "./media-names";
import { downloadNative, openMediaInPlayer } from "./media-native";

export type { ImageTarget, MediaTarget } from "./media-names";
export { canOpenInPlayer } from "./media-native";

const log = createLogger("image-actions");

type MediaItemTarget = MediaTarget & { downloadHref?: string };

type MediaAction = "copy" | "download";

export type ContextMedia = MediaTarget & { kind: "image" | "video" };

const FALLBACK_TYPE = "application/octet-stream";

const nativeFetch = async (src: string) => {
	const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");

	return tauriFetch(src, { method: "GET" });
};

const fetchResponse = async (src: string) => {
	try {
		return await fetch(src);
	} catch (thrown) {
		if (!isNativeShell()) throw thrown;

		return nativeFetch(src);
	}
};

const readBody = async (
	response: Response,
	onProgress: DownloadProgressHandler,
) => {
	const reader = response.body?.getReader();

	if (!reader) return response.blob();

	const total = Number(response.headers.get("content-length")) || undefined;
	const chunks: Uint8Array<ArrayBuffer>[] = [];
	let received = 0;

	for (;;) {
		const { done, value } = await reader.read();

		if (done) break;

		chunks.push(value);
		received += value.byteLength;
		onProgress(received, total);
	}

	return new Blob(chunks, {
		type: response.headers.get("content-type") ?? "",
	});
};

export const fetchMedia = async (
	src: string,
	fallbackType?: string,
	onProgress?: DownloadProgressHandler,
) => {
	const response = await fetchResponse(src);

	if (!response.ok) throw new Error(`media request failed: ${response.status}`);

	const header = response.headers
		.get("content-type")
		?.split(";")[0]
		?.trim()
		.toLowerCase();

	const type =
		header && header !== FALLBACK_TYPE ? header : (fallbackType ?? header);

	const blob = onProgress
		? await readBody(response, onProgress)
		: await response.blob();

	return type && blob.type !== type ? new Blob([blob], { type }) : blob;
};

const toPng = async (blob: Blob): Promise<Blob> => {
	if (blob.type === "image/png") return blob;

	const bitmap = await createImageBitmap(blob);
	const canvas = document.createElement("canvas");

	canvas.width = bitmap.width;
	canvas.height = bitmap.height;
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
	bitmap.close();

	return new Promise((resolve, reject) =>
		canvas.toBlob(
			(png) => (png ? resolve(png) : reject(new Error("png encode failed"))),
			"image/png",
		),
	);
};

const blockedCopy = (action: MediaAction, group: MediaGroup) => {
	const noun = NOUNS[group];
	const viewable = group !== "audio" && group !== "file";
	const openHint = viewable ? " You can still open it in full size." : "";

	if (action === "copy") {
		return {
			title: `This ${noun} can't be copied yet`,
			description: `Where it's stored doesn't let Colibri copy it so far.${openHint}`,
		};
	}

	return {
		title: `This ${noun} can't be downloaded yet`,
		description: `Where it's stored doesn't let Colibri save it so far.${openHint}`,
	};
};

const isBlocked = (thrown: unknown) => {
	if (isNativeShell()) return false;

	if (typeof navigator !== "undefined" && navigator.onLine === false) {
		return false;
	}

	if (thrown instanceof TypeError) return true;

	return thrown instanceof DOMException && thrown.name === "SecurityError";
};

const failure = (
	action: MediaAction,
	group: MediaGroup,
	thrown: unknown,
	id?: ToastId,
) => {
	const method = `media.${action}`;

	if (isBlocked(thrown)) {
		log.warn(`${method} blocked`, { reason: "cross-origin" });

		const copy = blockedCopy(action, group);

		toast.error(copy.title, { id, description: copy.description });

		return;
	}

	const error = classifyThrown(thrown, { method });

	log.warn(`${method} failed`, { code: error.code });

	const copy = describeError(error);
	const verb = action === "copy" ? "copy" : "download";

	toast.error(`Couldn't ${verb} the ${NOUNS[group]}`, {
		id,
		description: copy.description ?? "Give it another try.",
	});
};

export const copyImage = async (target: ImageTarget) => {
	try {
		const png = fetchMedia(target.src).then(toPng);

		await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
		toast.success("Image copied");
	} catch (thrown) {
		failure("copy", "image", thrown);
	}
};

const saveInBrowser = (blob: Blob, name: string) => {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");

	anchor.href = url;
	anchor.download = name;
	anchor.rel = "noopener";
	document.body.append(anchor);
	anchor.click();
	anchor.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

export const downloadMedia = async (target: MediaTarget) => {
	const url = isNativeShell() ? webUrlOf(target.src) : undefined;

	if (url) {
		await downloadNative(target, url);

		return;
	}

	const group = groupOf(target.mimeType);
	const progress = progressToast(target.name?.trim() || NOUNS[group]);
	let blob: Blob;

	try {
		blob = await fetchMedia(target.src, target.mimeType, progress.update);
	} catch (thrown) {
		progress.stop();
		failure("download", group, thrown, progress.id);

		return;
	}

	progress.stop();

	const name = mediaFileName(target, blob.type || target.mimeType);

	saveInBrowser(blob, name);
	toast.success(`Downloaded ${name}`, { id: progress.id });
};

const targetOfItem = (item: MediaItemTarget): MediaTarget => {
	return {
		src: item.downloadHref ?? item.src,
		name: item.name,
		mimeType: item.mimeType,
	};
};

export const downloadMediaItem = (item: MediaItemTarget) => {
	void downloadMedia(targetOfItem(item));
};

export const openMediaItemInPlayer = (
	item: MediaItemTarget,
	progress: (fraction: number | undefined) => void,
) => {
	return openMediaInPlayer(targetOfItem(item), progress);
};

const downloadImage = (target: ImageTarget) => {
	return downloadMedia(target);
};

export const mediaTargetOf = (
	element: Element | null,
): ContextMedia | undefined => {
	const host = element?.closest<HTMLElement>("[data-media-src]");
	const src = host?.dataset.mediaSrc;

	if (!host || !src) return undefined;

	return {
		src,
		name: host.dataset.mediaName || undefined,
		mimeType: host.dataset.mediaType || undefined,
		kind: host.dataset.mediaKind === "video" ? "video" : "image",
	};
};

export const lightboxImageActions = (
	items: () => readonly {
		src: string;
		downloadHref?: string;
		name?: string;
		kind?: string;
		mimeType?: string;
	}[],
) => {
	return {
		onCopyImage: (index: number) => {
			const item = items()[index];

			if (!item || item.kind === "video") return;

			void copyImage({ src: item.downloadHref ?? item.src, name: item.name });
		},
		onDownloadImage: (index: number) => {
			const item = items()[index];

			if (!item || item.kind === "video") return;

			void downloadImage({
				src: item.downloadHref ?? item.src,
				name: item.name,
			});
		},
		onDownload: (index: number) => {
			const item = items()[index];

			if (!item) return;

			void downloadMedia({
				src: item.downloadHref ?? item.src,
				name: item.name,
				mimeType: item.mimeType,
			});
		},
	};
};
