import {
	ColibriError,
	classifyThrown,
	createLogger,
} from "@colibri-social/lib";
import {
	ConfirmDialog,
	type ScreenShareAudioApp,
	type ScreenShareMenuProps,
	ScreenSharePicker,
	type ScreenShareSettings,
	type ScreenShareSource,
	type ScreenShareSurface,
	toast,
} from "@colibri-social/ui";
import {
	createEffect,
	createResource,
	createRoot,
	createSignal,
	on,
} from "solid-js";
import { withDeadline } from "../../auth/deadline";
import { VOICE_NOTICE_COPY } from "../../data/error-copy";
import {
	captureSurfaceKind,
	DISPLAY_MEDIA_FRAMERATE,
	type DisplaySurfaceHint,
	displayMediaRequest,
	displayVideoRequest,
	isLinuxApp,
	type ScreenShareOptions,
	supportsDisplayAudio,
	supportsDisplayMedia,
} from "../../data/screen-share";
import { emitSignal } from "../../data/signals";
import { voice } from "../../data/voice";
import { voiceSettings } from "../../data/voice-settings";
import {
	CaptureBridgeError,
	createNativeAudioTrack,
	createNativeCaptureTrack,
	listNativeAudioApps,
	listNativeCaptureSources,
	type NativeAudioCaptureKind,
	type NativeCapturePicker,
	type NativeCaptureSource,
	type NativeSourceKind,
	nativeCapturePermission,
	nativeCapturePicker,
	nativeCaptureQuality,
	nativeThumbnailUrl,
	openScreenRecordingSettings,
	prepareDisplayCapture,
	previewAspectRatio,
	startNativeAudioCapture,
	startNativeCapture,
	stopNativeCapture,
	supportsNativeCapture,
} from "../../native/screen-capture";
import { usePlatform } from "../../screen/platform";
import {
	isNativeShell,
	isTouchDevice,
} from "../../shell/desktop/window-chrome";

const log = createLogger("voice/screen-share");

const SCREEN_SHARE_COPY = {
	permissionTitle: "Colibri needs permission to record your screen",
	permissionDescription:
		"Turn on Screen Recording for Colibri in System Settings, then share again.",
	openSettings: "Open System Settings",
	notNow: "Not now",
	soundFailedTitle: "Your screen is shared without sound",
	soundFailedDescription:
		"Others can see your screen but can't hear it. Stop sharing and share again to try once more.",
} as const;

const [pickerOpen, setPickerOpen] = createSignal(false);
const [permissionOpen, setPermissionOpen] = createSignal(false);
const [surface, setSurface] = createSignal<ScreenShareSurface>("screen");
const [picker, setPicker] = createSignal<NativeCapturePicker>();

const CANCELLED_CAPTURE = new Set(["NotAllowedError", "AbortError"]);

const reportDisplayCaptureFailure = (error: unknown) => {
	const code = classifyThrown(error).code;

	log.warn("display capture failed", { code });

	emitSignal("screen capture failed", {
		tags: {
			"screen.capture": "browser",
			"error.code": code,
			"error.name": error instanceof Error ? error.name : "unknown",
		},
	});
};

const native = createRoot(() => {
	const [supported] = createResource(supportsNativeCapture, {
		initialValue: false,
	});

	return supported;
});

const mobileDevice = () => {
	return (
		typeof navigator !== "undefined" &&
		isTouchDevice(navigator.userAgent, navigator.maxTouchPoints)
	);
};

const linuxApp = () => {
	return isLinuxApp(
		typeof navigator === "undefined" ? undefined : navigator.userAgent,
		isNativeShell(),
	);
};

export const screenShareAvailable = () => {
	return (
		!mobileDevice() && (native() || (supportsDisplayMedia() && !linuxApp()))
	);
};

const audioSupported = () => {
	return native() || supportsDisplayAudio();
};

const nativeVideo = () => {
	return native() && !linuxApp() && picker()?.kind !== "browser";
};

const options = (): ScreenShareOptions => {
	const screen = voiceSettings().settings().screen;

	return {
		...screen,
		framerate: nativeVideo() ? screen.framerate : DISPLAY_MEDIA_FRAMERATE,
		shareAudio: audioSupported() && screen.shareAudio,
	};
};

export const screenShareSettings = (): ScreenShareSettings => {
	const screen = voiceSettings().settings().screen;

	return {
		...screen,
		framerate: nativeVideo() ? screen.framerate : undefined,
		shareAudio: audioSupported() ? screen.shareAudio : undefined,
	};
};

export const changeScreenShareSettings = (
	patch: Partial<ScreenShareSettings>,
) => {
	voiceSettings().updateScreen(patch);

	if (patch.resolution === undefined && patch.framerate === undefined) return;
	if (voice.screenSharing()) voice.applyScreenQuality(options());
};

export const screenShareMenu = (): ScreenShareMenuProps => {
	return {
		settings: screenShareSettings(),
		sharing: voice.screenSharing(),
		onSettingsChange: changeScreenShareSettings,
	};
};

const portal = () => {
	return native() && picker()?.kind === "portal";
};

const browserPicker = () => {
	return native() && picker()?.kind === "browser";
};

const loadPicker = async () => {
	try {
		setPicker(await nativeCapturePicker());
	} catch (error) {
		log.warn("reading the capture picker failed", {
			code: classifyThrown(error).code,
		});

		setPicker({ kind: "sources" });
	}
};

export const toggleScreenShare = async () => {
	if (voice.screenSharing()) {
		voice.stopScreenShare();

		return;
	}

	if (voice.screenshareDenied()) {
		const copy = VOICE_NOTICE_COPY.screenshareDenied;

		toast(copy.title, { description: copy.description });

		return;
	}

	log.debug("screen share requested", { native: native() });

	if (native() && !(await nativeCapturePermission(true))) {
		log.debug("screen share needs permission");
		setPermissionOpen(true);

		return;
	}

	if (native()) await loadPicker();

	setPickerOpen(true);
};

const failed = () => {
	const copy = VOICE_NOTICE_COPY.screenFailed;

	toast(copy.title, { description: copy.description });
};

const shareBrowser = async () => {
	const chosen = options();
	let stream: MediaStream;

	try {
		stream = await navigator.mediaDevices.getDisplayMedia(
			displayMediaRequest(chosen) as DisplayMediaStreamOptions,
		);
	} catch (error) {
		if (error instanceof DOMException && CANCELLED_CAPTURE.has(error.name)) {
			return;
		}

		reportDisplayCaptureFailure(error);
		failed();

		return;
	}

	const video = stream.getVideoTracks()[0];

	if (!video) {
		for (const track of stream.getTracks()) track.stop();

		failed();

		return;
	}

	await voice.shareScreen(
		{
			video,
			audio: chosen.shareAudio ? (stream.getAudioTracks()[0] ?? null) : null,
			release: () => {
				for (const track of stream.getTracks()) track.stop();
			},
		},
		chosen,
	);
};

const NATIVE_CAPTURE_DEADLINE_MS = 15_000;

let nativeCaptureClaim = 0;

const claimNativeCapture = () => {
	nativeCaptureClaim += 1;

	return nativeCaptureClaim;
};

const releaseNativeCapture = (claim: number) => {
	if (claim !== nativeCaptureClaim) return;

	void stopNativeCapture();
};

type NativeShareRequest = {
	systemDialog: boolean;
	audioApps?: string[];
};

const shareNative = async (
	source: NativeCaptureSource,
	request: NativeShareRequest = { systemDialog: false },
) => {
	const chosen = options();
	const claim = claimNativeCapture();
	let stage = "start";

	try {
		log.debug("starting the native capture", {
			kind: source.kind,
			systemDialog: request.systemDialog,
		});

		const starting = startNativeCapture(
			source.id,
			nativeCaptureQuality(chosen, source.width, source.height),
			chosen.shareAudio,
			request.audioApps,
		);

		const session = request.systemDialog
			? await starting
			: await withDeadline(
					starting,
					NATIVE_CAPTURE_DEADLINE_MS,
					() => new ColibriError({ code: "Timeout" }),
				);

		stage = "bridge";
		log.debug("the native capture started, connecting the bridge");

		const bridge = await withDeadline(
			createNativeCaptureTrack(session, chosen.shareAudio, () => {
				voice.stopScreenShare();
				failed();
			}),
			NATIVE_CAPTURE_DEADLINE_MS,
			() => new ColibriError({ code: "Timeout" }),
		);

		stage = "send";
		log.debug("the capture bridge is ready, sending the screen");

		await voice.shareScreen(
			{
				origin: "native",
				video: bridge.track,
				audio: bridge.audioTrack,
				sync: bridge.audioTrack ? bridge.sync : undefined,
				release: () => {
					bridge.stop();
					releaseNativeCapture(claim);
				},
			},
			chosen,
		);
	} catch (error) {
		releaseNativeCapture(claim);

		const failure = classifyThrown(error);

		if (failure.code === "NativeCancelled") {
			log.debug("the system dialog was cancelled");

			return;
		}

		const failedStage =
			error instanceof CaptureBridgeError ? error.stage : stage;

		log.warn("native capture failed", {
			code: failure.code,
			stage: failedStage,
			...(failure.serverMessage ? { reason: failure.serverMessage } : {}),
		});

		emitSignal("screen capture failed", {
			tags: {
				"screen.capture": "native",
				"screen.kind": source.kind,
				"screen.stage": failedStage,
				"error.code": failure.code,
			},
			details: failure.serverMessage ? { reason: failure.serverMessage } : {},
		});

		failed();
	}
};

type LinuxShareRequest = {
	surface: ScreenShareSurface;
	audioApp?: string;
	screenApps?: string[];
};

const SURFACE_HINT: Record<ScreenShareSurface, DisplaySurfaceHint> = {
	screen: "monitor",
	window: "window",
};

const soundFailed = () => {
	toast(SCREEN_SHARE_COPY.soundFailedTitle, {
		description: SCREEN_SHARE_COPY.soundFailedDescription,
	});
};

const startLinuxSound = async (
	kind: NativeAudioCaptureKind,
	audioApps: string[] | null,
) => {
	const claim = claimNativeCapture();
	let stage = "start";

	try {
		log.debug("starting the native sound", { kind });

		const session = await withDeadline(
			startNativeAudioCapture(kind, audioApps),
			NATIVE_CAPTURE_DEADLINE_MS,
			() => new ColibriError({ code: "Timeout" }),
		);

		stage = "bridge";

		const sound = await withDeadline(
			createNativeAudioTrack(session, (failedStage) => {
				log.warn("the screen sound stopped", { stage: failedStage });
			}),
			NATIVE_CAPTURE_DEADLINE_MS,
			() => new ColibriError({ code: "Timeout" }),
		);

		return {
			track: sound.track,
			sync: sound.sync,
			stop: () => {
				sound.stop();
				releaseNativeCapture(claim);
			},
		};
	} catch (error) {
		releaseNativeCapture(claim);

		log.warn("native screen sound failed", {
			code: classifyThrown(error).code,
			stage: error instanceof CaptureBridgeError ? error.stage : stage,
		});

		soundFailed();

		return null;
	}
};

const FIRST_FRAME_TIMEOUT_MS = 120_000;

const firstFrame = (track: MediaStreamTrack): Promise<boolean> => {
	return new Promise((resolve) => {
		if (track.readyState === "ended") {
			resolve(false);

			return;
		}

		const probe = document.createElement("video");

		probe.muted = true;
		probe.playsInline = true;
		probe.srcObject = new MediaStream([track]);

		let settled = false;

		const settle = (painted: boolean) => {
			if (settled) return;

			settled = true;
			clearTimeout(timer);
			track.removeEventListener("ended", ended);
			probe.pause();
			probe.srcObject = null;
			resolve(painted);
		};

		const ended = () => {
			return settle(false);
		};

		const timer = setTimeout(() => settle(false), FIRST_FRAME_TIMEOUT_MS);

		track.addEventListener("ended", ended);
		probe.requestVideoFrameCallback(() => settle(true));
		void probe.play().catch(() => settle(false));
	});
};

const shareLinux = async (request: LinuxShareRequest) => {
	const chosen = options();
	let stream: MediaStream;

	try {
		if (request.surface === "screen") await prepareDisplayCapture();

		stream = await navigator.mediaDevices.getDisplayMedia(
			displayVideoRequest(
				chosen,
				SURFACE_HINT[request.surface],
			) as DisplayMediaStreamOptions,
		);
	} catch (error) {
		if (error instanceof DOMException && CANCELLED_CAPTURE.has(error.name)) {
			log.debug("the system dialog was cancelled");

			return;
		}

		reportDisplayCaptureFailure(error);
		failed();

		return;
	}

	const stopStream = () => {
		for (const track of stream.getTracks()) track.stop();
	};

	const video = stream.getVideoTracks()[0];

	if (!video) {
		stopStream();
		failed();

		return;
	}

	if (!(await firstFrame(video))) {
		log.debug("the shared surface never sent a picture");
		stopStream();

		return;
	}

	const reported = video.getSettings().displaySurface;
	const kind = captureSurfaceKind(reported, SURFACE_HINT[request.surface]);

	log.debug("the system shared a surface", { kind, reported });

	const apps =
		kind === "window"
			? request.audioApp
				? [request.audioApp]
				: null
			: (request.screenApps ?? null);

	const sound = chosen.shareAudio ? await startLinuxSound(kind, apps) : null;

	await voice.shareScreen(
		{
			video,
			audio: sound?.track ?? null,
			sync: sound?.sync,
			release: () => {
				stopStream();
				sound?.stop();
			},
		},
		chosen,
	);
};

const toPickerSource = async (
	source: NativeCaptureSource,
): Promise<ScreenShareSource> => {
	return {
		id: source.id,
		kind: source.kind,
		name: source.name,
		application: source.application,
		thumbnail: source.hasThumbnail
			? await nativeThumbnailUrl(source.id)
			: undefined,
		aspectRatio: previewAspectRatio(source),
	};
};

const SURFACE_KIND: Record<ScreenShareSurface, NativeSourceKind> = {
	screen: "display",
	window: "window",
};

export const ScreenShareHost = () => {
	const platform = usePlatform();
	const [audioApps, setAudioApps] = createSignal<ScreenShareAudioApp[]>();
	const [audioApp, setAudioApp] = createSignal<string>();
	const [excludedApps, setExcludedApps] = createSignal<string[]>();
	const [sources, setSources] = createSignal<NativeCaptureSource[]>([]);
	const [shown, setShown] = createSignal<ScreenShareSource[]>([]);
	const [loading, setLoading] = createSignal(false);
	const [listFailed, setListFailed] = createSignal(false);
	let listing = 0;

	const list = async () => {
		const run = ++listing;

		setLoading(true);
		setListFailed(false);

		try {
			const next = await listNativeCaptureSources();
			const mapped = await Promise.all(next.map(toPickerSource));

			if (run !== listing) return;

			log.debug("capture sources listed", { count: next.length });
			setSources(next);
			setShown(mapped);
		} catch (error) {
			if (run !== listing) return;

			log.warn("listing capture sources failed", {
				code: classifyThrown(error).code,
			});

			setListFailed(true);
		} finally {
			if (run === listing) setLoading(false);
		}
	};

	createEffect(
		on(pickerOpen, (open) => {
			if (!open) {
				listing += 1;
				setSources([]);
				setShown([]);
				setLoading(false);
				setAudioApps(undefined);
				setAudioApp(undefined);
				setExcludedApps(undefined);

				return;
			}

			if (native() && !browserPicker()) void list();
		}),
	);

	let audioListing = 0;

	createEffect(
		on(
			() =>
				[
					pickerOpen(),
					native(),
					portal(),
					screenShareSettings().shareAudio,
				] as const,
			([open, nativeCapture, systemDialog, shareAudio]) => {
				const run = ++audioListing;

				if (!open || !nativeCapture || !shareAudio) return;

				const windowSource = systemDialog
					? sources().find((entry) => entry.kind === "window")
					: undefined;

				void listNativeAudioApps(windowSource?.id)
					.then((apps) => {
						if (run !== audioListing) return;

						setAudioApps(
							apps.map(({ id, name, router }) => ({ id, name, router })),
						);

						const preselected = apps.find((app) => app.preselected);

						if (preselected && audioApp() === undefined) {
							setAudioApp(preselected.id);
						}

						if (excludedApps() === undefined) {
							setExcludedApps(
								apps.filter((app) => app.router).map((app) => app.id),
							);
						}
					})
					.catch((error) => {
						if (run !== audioListing) return;

						log.warn("listing audio apps failed", {
							code: classifyThrown(error).code,
						});

						setAudioApps([]);
					});
			},
		),
	);

	createEffect(
		on(
			() => voice.current(),
			(call) => {
				if (call) return;

				setPickerOpen(false);
				setPermissionOpen(false);
			},
		),
	);

	const screenAudioApps = (): string[] | undefined => {
		const apps = audioApps();
		const excluded = excludedApps() ?? [];

		if (!apps?.some((app) => app.router) || excluded.length === 0) {
			return undefined;
		}

		return apps
			.filter((app) => !excluded.includes(app.id))
			.map((app) => app.id);
	};

	const share = (picked?: ScreenShareSource) => {
		const systemDialog = portal();
		const chosenSurface = surface();

		if (browserPicker()) {
			const chosenApp = audioApp();
			const screenApps = screenAudioApps();

			setPickerOpen(false);

			void shareLinux({
				surface: chosenSurface,
				audioApp: chosenApp,
				screenApps,
			});

			return;
		}

		const source = systemDialog
			? sources().find((entry) => entry.kind === SURFACE_KIND[chosenSurface])
			: sources().find((entry) => entry.id === picked?.id);

		const chosenApp = audioApp();

		const wholeScreen = systemDialog
			? chosenSurface === "screen"
			: source?.kind === "display";

		const screenApps = wholeScreen ? screenAudioApps() : undefined;

		setPickerOpen(false);

		if (!native()) {
			void shareBrowser();

			return;
		}

		if (systemDialog && source) {
			void shareNative(source, {
				systemDialog: true,
				audioApps:
					chosenSurface === "window"
						? chosenApp
							? [chosenApp]
							: []
						: screenApps,
			});

			return;
		}

		if (!source) {
			log.warn("the picked capture source is gone");
			failed();

			return;
		}

		void shareNative(source, { systemDialog: false, audioApps: screenApps });
	};

	const pickerMode = () => {
		if (!native()) return "browser";

		return portal() || browserPicker() ? "system" : "native";
	};

	return (
		<>
			<ScreenSharePicker
				open={pickerOpen()}
				onOpenChange={setPickerOpen}
				mode={pickerMode()}
				surface={surface()}
				onSurfaceChange={setSurface}
				platform={platform()}
				sources={shown()}
				loading={loading()}
				failed={listFailed()}
				onRetry={() => void list()}
				onOpenPermissionSettings={
					native() ? () => void openScreenRecordingSettings() : undefined
				}
				settings={screenShareSettings()}
				onSettingsChange={changeScreenShareSettings}
				onShare={share}
				audioApps={audioApps()}
				audioApp={audioApp()}
				onAudioAppChange={setAudioApp}
				audioAppFallback={browserPicker() ? "everything" : "none"}
				excludedAudioApps={excludedApps()}
				onExcludedAudioAppsChange={setExcludedApps}
			/>
			<ConfirmDialog
				open={permissionOpen()}
				onOpenChange={setPermissionOpen}
				title={SCREEN_SHARE_COPY.permissionTitle}
				description={SCREEN_SHARE_COPY.permissionDescription}
				confirmLabel={SCREEN_SHARE_COPY.openSettings}
				cancelLabel={SCREEN_SHARE_COPY.notNow}
				onConfirm={async () => {
					try {
						await openScreenRecordingSettings();
					} catch (error) {
						log.warn("opening privacy settings failed", {
							code: classifyThrown(error).code,
						});
					}
				}}
			/>
		</>
	);
};
