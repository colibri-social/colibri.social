import { classifyThrown, createLogger } from "@colibri-social/lib";
import { classifyNativeError, isNativeShell } from "../../auth/native";
import {
	fitScreenSize,
	type ScreenShareQuality,
	screenIntermediateBitrate,
} from "../../data/screen-share";
import { createNativeAudioBridge, type NativeAudioBridge } from "./audio";
import {
	type AvSync,
	type AvSyncReading,
	createBridgeSync,
	NO_SYNC,
	sharedNow,
} from "./av-sync";
import {
	armSharedFrames,
	releaseSharedFrames,
	SHARED_FRAME_MAX_AGE_MS,
	sharedFrame,
	sharedFramesGeneration,
} from "./shared-frames";
import { workerSource } from "./worker";

export type NativeSourceKind = "display" | "window" | "application";

export type NativeCaptureSource = {
	id: string;
	kind: NativeSourceKind;
	name: string;
	application: string | null;
	width: number;
	height: number;
	hasThumbnail: boolean;
};

export type NativeCaptureSession = {
	url: string;
	token: string;
};

export type NativeCaptureQuality = {
	width: number;
	height: number;
	framerate: number;
	maxBitrate: number;
};

export type NativeCapturePicker = {
	kind: "sources" | "portal" | "browser";
};

export type NativeAudioCaptureKind = "display" | "window";

export type NativeAudioApp = {
	id: string;
	name: string;
	processId: number | null;
	iconName: string | null;
	binary: string | null;
	preselected: boolean;
	router: boolean;
};

export type NativeCaptureTrack = {
	track: MediaStreamTrack;
	audioTrack: MediaStreamTrack | null;
	sync: () => AvSyncReading;
	stop: () => void;
};

const log = createLogger("screen-capture");

const invoke = async <T>(
	command: string,
	args?: Record<string, unknown>,
): Promise<T> => {
	const core = await import("@tauri-apps/api/core");

	try {
		return await core.invoke<T>(command, args);
	} catch (error) {
		throw classifyNativeError(error, command);
	}
};

export const nativeCaptureQuality = (
	quality: ScreenShareQuality,
	sourceWidth: number,
	sourceHeight: number,
): NativeCaptureQuality => {
	const safeWidth = Math.max(2, Math.round(sourceWidth) || 1920);
	const safeHeight = Math.max(2, Math.round(sourceHeight) || 1080);

	const size = fitScreenSize(quality.resolution, {
		width: safeWidth,
		height: safeHeight,
	});

	return {
		width: size.width,
		height: size.height,
		framerate: quality.framerate,
		maxBitrate: screenIntermediateBitrate(quality),
	};
};

const MIN_PREVIEW_RATIO = 0.5;
const MAX_PREVIEW_RATIO = 3.5;

export const previewAspectRatio = (source: {
	width: number;
	height: number;
}): number => {
	const wide = Math.max(1, source.width);
	const high = Math.max(1, source.height);

	return Math.min(MAX_PREVIEW_RATIO, Math.max(MIN_PREVIEW_RATIO, wide / high));
};

export const supportsNativeCapture = async (): Promise<boolean> => {
	if (!isNativeShell()) return false;
	if (typeof VideoDecoder === "undefined") return false;
	if (typeof Worker === "undefined") return false;

	try {
		return await invoke<boolean>("screen_capture_supported");
	} catch (error) {
		log.debug("capture support check failed", {
			code: classifyThrown(error).code,
		});

		return false;
	}
};

export const nativeCapturePermission = async (
	request: boolean,
): Promise<boolean> => {
	if (!isNativeShell()) return false;

	try {
		return await invoke<boolean>("screen_capture_permission", { request });
	} catch (error) {
		log.warn("capture permission check failed", {
			code: classifyThrown(error).code,
		});

		return false;
	}
};

export const openScreenRecordingSettings = (): Promise<void> => {
	return invoke<void>("screen_capture_open_settings");
};

export const listNativeCaptureSources = (): Promise<NativeCaptureSource[]> => {
	return invoke<NativeCaptureSource[]>("screen_capture_list_sources");
};

export const nativeCapturePicker = (): Promise<NativeCapturePicker> => {
	return invoke<NativeCapturePicker>("screen_capture_picker");
};

export const prepareDisplayCapture = (): Promise<void> => {
	return invoke<void>("screen_capture_prepare_display");
};

export const listNativeAudioApps = (
	sourceId?: string,
): Promise<NativeAudioApp[]> => {
	return invoke<NativeAudioApp[]>("screen_capture_list_audio_apps", {
		sourceId: sourceId ?? null,
	});
};

export const startNativeCapture = (
	sourceId: string,
	quality: NativeCaptureQuality,
	captureAudio: boolean,
	audioApps?: string[],
): Promise<NativeCaptureSession> => {
	return invoke<NativeCaptureSession>("screen_capture_start", {
		sourceId,
		quality,
		captureAudio,
		audioApps: audioApps ?? null,
		sharedFrames: mainThreadSinkAvailable() && armSharedFrames(),
	});
};

export const startNativeAudioCapture = (
	kind: NativeAudioCaptureKind,
	audioApps: string[] | null,
): Promise<NativeCaptureSession> => {
	return invoke<NativeCaptureSession>("screen_capture_start_audio", {
		kind,
		audioApps,
	});
};

export const stopNativeCapture = async (): Promise<void> => {
	if (!isNativeShell()) return;

	try {
		await invoke<void>("screen_capture_stop");
	} catch (error) {
		log.debug("capture stop failed", { code: classifyThrown(error).code });
	}
};

export const nativeThumbnailUrl = async (id: string): Promise<string> => {
	const { convertFileSrc } = await import("@tauri-apps/api/core");

	return convertFileSrc(id, "capture-thumb");
};

type TrackSink = {
	track: MediaStreamTrack;
	writable: WritableStream<VideoFrame>;
};

type TrackGenerator = new (options: { kind: string }) => unknown;

const mainThreadGenerator = (): TrackGenerator | null => {
	const generator = (
		globalThis as unknown as { MediaStreamTrackGenerator?: TrackGenerator }
	).MediaStreamTrackGenerator;

	return typeof generator === "function" ? generator : null;
};

const mainThreadSinkAvailable = (): boolean => {
	return mainThreadGenerator() !== null;
};

const createMainThreadSink = (): TrackSink | null => {
	const generator = mainThreadGenerator();

	if (!generator) return null;

	const created = new generator({ kind: "video" }) as MediaStreamTrack & {
		writable: WritableStream<VideoFrame>;
	};

	return { track: created, writable: created.writable };
};

export type CaptureCleanupTargets = {
	worker: Pick<Worker, "terminate">;
	revoke: () => void;
	audio: { stop: () => void } | null;
	writer: Pick<WritableStreamDefaultWriter<VideoFrame>, "close"> | null;
};

export const createCaptureCleanup = (
	targets: CaptureCleanupTargets,
): (() => void) => {
	let done = false;

	return () => {
		if (done) return;

		done = true;
		targets.worker.terminate();
		targets.revoke();
		targets.audio?.stop();

		try {
			void targets.writer?.close().catch(() => {});
		} catch {
			return;
		}
	};
};

export type CaptureFailureStage = "bridge" | "connection" | "decode";

export class CaptureBridgeError extends Error {
	constructor(
		readonly stage: CaptureFailureStage,
		message: string,
	) {
		super(message);
		this.name = "CaptureBridgeError";
	}
}

type WorkerMessage =
	| { type: "ready" }
	| { type: "track"; track: MediaStreamTrack }
	| { type: "frame"; frame: VideoFrame; captured: number | null }
	| { type: "videoLag"; lag: number }
	| {
			type: "sharedFrame";
			slot: number;
			timestamp: number;
			captured: number | null;
	  }
	| {
			type: "audio";
			frames: number;
			planes: Float32Array[];
			captured: number | null;
	  }
	| { type: "error"; stage: CaptureFailureStage; message: string }
	| { type: "ended" };

type BridgeMode = "main" | "worker" | "audio";

type BridgeConnection = {
	track: MediaStreamTrack | null;
	stop: () => void;
};

const connectBridge = (
	session: NativeCaptureSession,
	mode: BridgeMode,
	audio: NativeAudioBridge | null,
	sink: TrackSink | null,
	sync: AvSync | null,
	onFailure?: (stage: CaptureFailureStage) => void,
): Promise<BridgeConnection> => {
	return new Promise<BridgeConnection>((resolve, reject) => {
		const blob = new Blob([workerSource()], { type: "text/javascript" });
		const url = URL.createObjectURL(blob);
		const worker = new Worker(url, { type: "module" });
		const writer = sink?.writable.getWriter() ?? null;
		let settled = false;

		const sharedOwner = sharedFramesGeneration();

		const cleanupTargets = createCaptureCleanup({
			worker,
			revoke: () => URL.revokeObjectURL(url),
			audio,
			writer,
		});

		const cleanup = () => {
			cleanupTargets();

			if (mode !== "audio") releaseSharedFrames(sharedOwner);
		};

		const settle = (track: MediaStreamTrack | null) => {
			settled = true;

			resolve({
				track,
				stop: () => {
					worker.postMessage({ type: "stop" });
					cleanup();
				},
			});
		};

		worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
			const data = event.data;

			if (data.type === "audio") {
				if (data.captured !== null && data.captured !== undefined) {
					sync?.audio(sharedNow() - data.captured);
				}

				audio?.push({ frames: data.frames, planes: data.planes });

				return;
			}

			if (data.type === "videoLag") {
				sync?.video(data.lag);

				return;
			}

			if (data.type === "frame") {
				if (!writer) {
					data.frame.close();

					return;
				}

				if (data.captured !== null && data.captured !== undefined) {
					sync?.video(sharedNow() - data.captured);
				}

				writer
					.write(data.frame)
					.catch(() => {})
					.finally(() => data.frame.close());

				return;
			}

			if (data.type === "sharedFrame") {
				const lag = data.captured === null ? null : sharedNow() - data.captured;

				if (!writer || (lag !== null && lag > SHARED_FRAME_MAX_AGE_MS)) return;

				const frame = sharedFrame(data.slot, data.timestamp);

				if (!frame) return;

				if (lag !== null) sync?.video(lag);

				writer
					.write(frame)
					.catch(() => {})
					.finally(() => frame.close());

				return;
			}

			if (data.type === "ready" && mode === "audio") {
				settle(null);

				return;
			}

			if (data.type === "ready" && sink) {
				settle(sink.track);

				return;
			}

			if (data.type === "track") {
				settle(data.track);

				return;
			}

			if (data.type === "error") {
				cleanup();

				if (!settled) {
					settled = true;
					reject(new CaptureBridgeError(data.stage, data.message));

					return;
				}

				log.warn("the screen capture stopped", { stage: data.stage });
				onFailure?.(data.stage);

				return;
			}

			if (data.type === "ended") cleanup();
		};

		worker.onerror = () => {
			if (settled) return;

			settled = true;
			cleanup();

			reject(
				new CaptureBridgeError("bridge", "the capture bridge failed to start"),
			);
		};

		worker.postMessage({ url: session.url, token: session.token, mode });
	});
};

export const createNativeCaptureTrack = async (
	session: NativeCaptureSession,
	withAudio: boolean,
	onFailure?: (stage: CaptureFailureStage) => void,
): Promise<NativeCaptureTrack> => {
	const audio = withAudio ? await createNativeAudioBridge() : null;
	const sink = createMainThreadSink();
	const sync = audio ? createBridgeSync(audio) : null;

	const connection = await connectBridge(
		session,
		sink ? "main" : "worker",
		audio,
		sink,
		sync,
		onFailure,
	);

	if (!connection.track) {
		connection.stop();

		throw new CaptureBridgeError("bridge", "the capture bridge sent no video");
	}

	return {
		track: connection.track,
		audioTrack: audio?.track ?? null,
		sync: () => sync?.reading() ?? NO_SYNC,
		stop: connection.stop,
	};
};

export type NativeAudioTrack = {
	track: MediaStreamTrack;
	sync: () => AvSyncReading;
	stop: () => void;
};

export const createNativeAudioTrack = async (
	session: NativeCaptureSession,
	onFailure?: (stage: CaptureFailureStage) => void,
): Promise<NativeAudioTrack> => {
	const audio = await createNativeAudioBridge();
	const sync = createBridgeSync(audio, 0);

	const connection = await connectBridge(
		session,
		"audio",
		audio,
		null,
		sync,
		onFailure,
	);

	return {
		track: audio.track,
		sync: sync.reading,
		stop: connection.stop,
	};
};
