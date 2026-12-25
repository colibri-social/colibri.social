import {
	type CameraPreviewState,
	type MicTestState,
	Video,
	VoiceVideoSettings,
} from "@colibri-social/ui";
import { createEffect, createSignal, onCleanup, onMount } from "solid-js";
import {
	androidMicrophones,
	selectedMicrophone,
} from "../../../data/android-microphones";
import {
	canPickSpeaker,
	canSetPlaybackVolume,
	listMediaDevices,
	type MediaDeviceLists,
	type MicTest,
	NO_DEVICES,
	startCameraPreview,
	startMicTest,
	stopMediaStream,
	unlockAudioDevices,
	watchMediaDevices,
} from "../../../data/media-devices";
import { screenCodecOverride } from "../../../data/screen-codec-override";
import { useData } from "../../../data/store";
import { loudnessGain } from "../../../data/voice/volumes";
import { voiceSettings } from "../../../data/voice-settings";
import type { Platform } from "../../../screen/platform";
import { isAndroid } from "../../channel/message/media-names";
import {
	changeScreenShareSettings,
	screenShareAvailable,
	screenShareSettings,
} from "../../voice/screen-share";
import { reportDeviceError } from "./device-error";

const hasMediaDevices = () => {
	return (
		typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia
	);
};

export default function VoiceVideoPage(props: { platform: Platform }) {
	const data = useData();
	const voice = voiceSettings();
	const media = hasMediaDevices();
	const [screenCodec, setScreenCodec] = screenCodecOverride();

	const pickSpeaker = canPickSpeaker();
	const speakerVolume = pickSpeaker || canSetPlaybackVolume();

	const [devices, setDevices] = createSignal<MediaDeviceLists>(NO_DEVICES);
	const [unlocking, setUnlocking] = createSignal(false);
	let disposed = false;

	const microphones = () => {
		const listed = devices().microphones;

		return isAndroid() ? androidMicrophones(listed) : listed;
	};

	const refresh = () => {
		return void listMediaDevices().then(setDevices);
	};

	const unlockDevices = async () => {
		if (unlocking()) return;

		setUnlocking(true);

		try {
			const lists = await unlockAudioDevices();

			if (!disposed) setDevices(lists);
		} catch (error) {
			if (disposed) return;

			reportDeviceError(
				error,
				"settings.unlockDevices",
				"Couldn't list your devices",
			);
		} finally {
			setUnlocking(false);
		}
	};

	const [micTest, setMicTest] = createSignal<MicTestState>("idle");
	const [micLevel, setMicLevel] = createSignal(0);
	let test: MicTest | undefined;
	let testRun = 0;

	const stopTest = () => {
		testRun += 1;
		test?.stop();
		test = undefined;
		setMicTest("idle");
		setMicLevel(0);
	};

	const startTest = async () => {
		const run = ++testRun;

		setMicTest("starting");

		try {
			const started = await startMicTest({
				microphone: voice.settings().microphone,
				noiseSuppression: voice.settings().noiseSuppression,
				gain: () => loudnessGain(voice.settings().inputVolume),
				onLevel: setMicLevel,
			});

			if (run !== testRun) {
				started.stop();

				return;
			}

			test = started;
			setMicTest("running");
			refresh();
		} catch (error) {
			if (run !== testRun) return;

			setMicTest("idle");

			reportDeviceError(
				error,
				"settings.micTest",
				"Couldn't start the microphone test",
			);
		}
	};

	const restartTest = () => {
		if (micTest() === "idle") return;

		stopTest();
		void startTest();
	};

	const [stream, setStream] = createSignal<MediaStream>();

	const [cameraState, setCameraState] =
		createSignal<CameraPreviewState>("idle");

	const [cameraError, setCameraError] = createSignal<string>();
	let cameraRun = 0;

	const releaseCamera = () => {
		cameraRun += 1;

		const current = stream();

		if (current) stopMediaStream(current);

		setStream(undefined);
	};

	const stopCamera = () => {
		releaseCamera();
		setCameraState("idle");
	};

	const startCamera = async () => {
		releaseCamera();

		const run = cameraRun;

		setCameraState("loading");

		try {
			const next = await startCameraPreview(voice.settings().camera);

			if (run !== cameraRun) {
				stopMediaStream(next);

				return;
			}

			setStream(next);
			setCameraState("ready");
			refresh();
		} catch (error) {
			if (run !== cameraRun) return;

			const copy = reportDeviceError(
				error,
				"settings.cameraPreview",
				"Couldn't start your camera",
			);

			setCameraError(copy.description ?? copy.title);
			setCameraState("error");
		}
	};

	onMount(refresh);
	onCleanup(watchMediaDevices(refresh));

	onCleanup(() => {
		disposed = true;
		stopTest();
		stopCamera();
	});

	const voiceView = () => {
		return data.preferences.client().voiceView;
	};

	const setVoiceView = (patch: Partial<ReturnType<typeof voiceView>>) => {
		return void data.preferences.setClient({ voiceView: patch });
	};

	return (
		<VoiceVideoSettings
			platform={props.platform}
			devicesLocked={devices().microphoneLocked}
			devicesUnlocking={unlocking()}
			onUnlockDevices={() => void unlockDevices()}
			microphones={microphones()}
			microphone={selectedMicrophone(
				microphones(),
				voice.settings().microphone,
			)}
			onMicrophoneChange={(id) => {
				voice.update({ microphone: id });
				restartTest();
			}}
			inputVolume={voice.settings().inputVolume}
			onInputVolumeChange={(volume) => voice.update({ inputVolume: volume })}
			micTest={micTest()}
			micLevel={micLevel()}
			onMicTestToggle={() => {
				if (micTest() === "idle") void startTest();
				else stopTest();
			}}
			speakers={pickSpeaker ? devices().speakers : undefined}
			speaker={voice.settings().speaker}
			onSpeakerChange={(id) => voice.update({ speaker: id })}
			outputVolume={speakerVolume ? voice.settings().outputVolume : undefined}
			onOutputVolumeChange={(volume) => voice.update({ outputVolume: volume })}
			noiseSuppression={voice.settings().noiseSuppression}
			onNoiseSuppressionChange={(enabled) => {
				voice.update({ noiseSuppression: enabled });
				restartTest();
			}}
			voiceGate={voice.settings().voiceGate}
			onVoiceGateChange={(enabled) => voice.update({ voiceGate: enabled })}
			confirmJoin={voiceView().confirmJoin}
			onConfirmJoinChange={(enabled) => setVoiceView({ confirmJoin: enabled })}
			showNonVideoParticipants={voiceView().showNonVideoParticipants}
			onShowNonVideoParticipantsChange={(enabled) =>
				setVoiceView({ showNonVideoParticipants: enabled })
			}
			showOwnCamera={voiceView().showOwnCamera}
			onShowOwnCameraChange={(enabled) =>
				setVoiceView({ showOwnCamera: enabled })
			}
			cameras={media ? devices().cameras : undefined}
			camera={voice.settings().camera}
			onCameraChange={(id) => {
				voice.update({ camera: id });

				if (cameraState() !== "idle") void startCamera();
			}}
			cameraPreviewState={cameraState()}
			onCameraPreviewToggle={() => {
				const state = cameraState();

				if (state === "ready" || state === "loading") stopCamera();
				else void startCamera();
			}}
			cameraError={cameraError()}
			screenShare={screenShareAvailable() ? screenShareSettings() : undefined}
			onScreenShareChange={changeScreenShareSettings}
			screenCodec={
				screenShareAvailable() && data.preferences.client().developerMode
					? { value: screenCodec(), onChange: setScreenCodec }
					: undefined
			}
			cameraPreview={
				<Video
					data-camera-video=""
					class="size-full -scale-x-100 object-cover"
					autoplay
					muted
					playsinline
					ref={(element) => {
						createEffect(() => {
							element.srcObject = stream() ?? null;
						});
					}}
				/>
			}
		/>
	);
}
