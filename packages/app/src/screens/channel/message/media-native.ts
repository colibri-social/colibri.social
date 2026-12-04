import { createLogger } from "@colibri-social/lib";
import { toast } from "@colibri-social/ui";
import { classifyNativeError } from "../../../auth/native";
import { isLinuxApp } from "../../../data/screen-share";
import { isNativeShell } from "../../../shell/desktop/window-chrome";
import {
	ANDROID_FOLDERS,
	groupOf,
	isAndroid,
	type MediaGroup,
	type MediaTarget,
	NOUNS,
	nativeFileName,
	webUrlOf,
} from "./media-names";

const log = createLogger("image-actions");

type DownloadProgress = {
	received: number;
	total?: number | null;
};

type SavedFile = {
	name: string;
	type: string;
	destination?: string | null;
	reveal?: string | null;
};

const SAVE_COMMAND = "save_url";
const REVEAL_COMMAND = "reveal_saved_file";
const PLAYER_COMMAND = "open_media_url";

const savedMessage = (saved: SavedFile) => {
	if (saved.destination === "photos") return `Saved ${saved.name} to Photos`;

	if (isAndroid()) {
		return `Saved ${saved.name} to ${ANDROID_FOLDERS[groupOf(saved.type)]}`;
	}

	return `Saved ${saved.name}`;
};

const nativeFailure = (group: MediaGroup, thrown: unknown) => {
	const error = classifyNativeError(thrown, SAVE_COMMAND);

	log.warn("media.download failed", { code: error.code });

	if (error.code === "NativeCancelled") return;

	if (error.code === "NativeUnavailable") {
		toast.error("Saving files doesn't work on this device yet");

		return;
	}

	if (error.code === "DevicePermissionDenied") {
		toast.error(`Colibri can't save the ${NOUNS[group]} to your photos`, {
			description:
				"Turn on photo access for Colibri in the Settings app, then try again.",
		});

		return;
	}

	toast.error(`Couldn't save the ${NOUNS[group]}`, {
		description: "Give it another try.",
	});
};

const revealSaved = async (id: string) => {
	const { invoke } = await import("@tauri-apps/api/core");

	try {
		await invoke(REVEAL_COMMAND, { id });
	} catch (thrown) {
		const error = classifyNativeError(thrown, REVEAL_COMMAND);

		log.warn("media.reveal failed", { code: error.code });

		toast.error("Couldn't open the folder", {
			description: "The file may have been moved or deleted.",
		});
	}
};

const revealAction = (saved: SavedFile) => {
	const id = saved.reveal;

	if (!id) return undefined;

	return {
		label: "Open folder",
		onClick: () => void revealSaved(id),
	};
};

export const downloadNative = async (target: MediaTarget, url: string) => {
	const { invoke } = await import("@tauri-apps/api/core");

	try {
		const saved = await invoke<SavedFile | null>(SAVE_COMMAND, {
			url,
			name: nativeFileName(target),
			type: target.mimeType,
		});

		if (!saved) return;

		const action = revealAction(saved);

		if (action) toast.success(savedMessage(saved), { action });
		else toast.success(savedMessage(saved));
	} catch (thrown) {
		nativeFailure(groupOf(target.mimeType), thrown);
	}
};

export const canOpenInPlayer = () => {
	return isLinuxApp(
		typeof navigator === "undefined" ? undefined : navigator.userAgent,
		isNativeShell(),
	);
};

export const openMediaInPlayer = async (
	target: MediaTarget,
	progress: (fraction: number | undefined) => void,
) => {
	const url = webUrlOf(target.src);

	if (!url) return;

	const { Channel, invoke } = await import("@tauri-apps/api/core");
	const onProgress = new Channel<DownloadProgress>();

	onProgress.onmessage = ({ received, total }) =>
		progress(total ? Math.min(1, received / total) : undefined);

	try {
		await invoke(PLAYER_COMMAND, {
			url,
			name: nativeFileName(target),
			type: target.mimeType,
			onProgress,
		});
	} catch (thrown) {
		const error = classifyNativeError(thrown, PLAYER_COMMAND);

		log.warn("media.open_player failed", { code: error.code });

		toast.error("Couldn't open the video", {
			description: "Download it instead, then open it from your files.",
		});
	}
};
