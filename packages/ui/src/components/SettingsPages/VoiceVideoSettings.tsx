import { createUniqueId, Index, type JSX, Match, Show, Switch } from "solid-js";
import { cx } from "../../utils/cx";
import { createSlot } from "../../utils/slot";
import { Button } from "../Button/Button";
import { ListGroup, ToggleRow } from "../List/List";
import { Select, type SelectPlatform } from "../Select/Select";
import { Slider } from "../Slider/Slider";
import { Spinner } from "../Spinner/Spinner";
import {
	ScreenCodecSetting,
	type ScreenCodecSettingValue,
} from "./ScreenCodecSetting";
import { SettingsField, SettingsPage } from "./shared";

export type DeviceOption = { id: string; label: string };

export type MicTestState = "idle" | "starting" | "running";

export type CameraPreviewState = "idle" | "loading" | "ready" | "error";

export type ScreenShareResolution = "720" | "1080" | "1440" | "source";

export type ScreenShareFramerate = 15 | 30 | 60;

export type ScreenShareSettings = {
	resolution: ScreenShareResolution;
	framerate?: ScreenShareFramerate;
	shareAudio?: boolean;
};

export const SCREEN_SHARE_RESOLUTIONS: readonly ScreenShareResolution[] = [
	"720",
	"1080",
	"1440",
	"source",
];

export const SCREEN_SHARE_FRAMERATES: readonly ScreenShareFramerate[] = [
	15, 30, 60,
];

export const screenShareResolutionLabel = (
	resolution: ScreenShareResolution,
) => {
	return resolution === "source" ? "Full size" : `${resolution}p`;
};

export const screenShareFramerateLabel = (framerate: ScreenShareFramerate) => {
	return `${framerate} per second`;
};

export const MAX_DEVICE_VOLUME = 200;

const METER_SEGMENTS = 32;

const segmentTone = (index: number) => {
	const at = index / METER_SEGMENTS;

	if (at < 0.6) return "bg-success";
	if (at < 0.85) return "bg-warning";

	return "bg-destructive";
};

export type MicLevelMeterProps = {
	level: number;
	active?: boolean;
	class?: string;
};

export const MicLevelMeter = (props: MicLevelMeterProps) => {
	const level = () => {
		return Math.min(1, Math.max(0, props.level));
	};

	const lit = () => {
		return props.active === false ? 0 : level() * METER_SEGMENTS;
	};

	return (
		<div
			data-mic-meter=""
			class={cx(
				"relative flex h-5 min-w-0 flex-1 items-stretch justify-between gap-0.5",
				props.class,
			)}
		>
			<meter
				aria-label="Microphone level"
				min={0}
				max={100}
				value={Math.round(level() * 100)}
				class="sr-only"
			/>
			<Index each={Array.from({ length: METER_SEGMENTS })}>
				{(_, index) => (
					<span
						aria-hidden="true"
						data-lit={index < lit() || undefined}
						class={cx(
							"w-1 min-w-px shrink rounded-full bg-secondary",
							index < lit() && segmentTone(index),
						)}
					/>
				)}
			</Index>
		</div>
	);
};

export type VoiceVideoSettingsProps = {
	platform?: SelectPlatform;
	devicesLocked?: boolean;
	devicesUnlocking?: boolean;
	onUnlockDevices?: () => void;
	microphones: DeviceOption[];
	microphone?: string;
	onMicrophoneChange?: (id: string | undefined) => void;
	inputVolume: number;
	onInputVolumeChange?: (volume: number) => void;
	micTest: MicTestState;
	micLevel: number;
	onMicTestToggle?: () => void;
	speakers?: DeviceOption[];
	speaker?: string;
	onSpeakerChange?: (id: string | undefined) => void;
	outputVolume?: number;
	onOutputVolumeChange?: (volume: number) => void;
	noiseSuppression: boolean;
	onNoiseSuppressionChange?: (enabled: boolean) => void;
	voiceGate: boolean;
	onVoiceGateChange?: (enabled: boolean) => void;
	confirmJoin: boolean;
	onConfirmJoinChange?: (enabled: boolean) => void;
	showNonVideoParticipants: boolean;
	onShowNonVideoParticipantsChange?: (enabled: boolean) => void;
	showOwnCamera: boolean;
	onShowOwnCameraChange?: (enabled: boolean) => void;
	cameras?: DeviceOption[];
	camera?: string;
	onCameraChange?: (id: string | undefined) => void;
	cameraPreview?: JSX.Element;
	cameraPreviewState?: CameraPreviewState;
	onCameraPreviewToggle?: () => void;
	cameraError?: JSX.Element;
	screenShare?: ScreenShareSettings;
	onScreenShareChange?: (patch: Partial<ScreenShareSettings>) => void;
	screenCodec?: ScreenCodecSettingValue;
	class?: string;
};

type DeviceSelectProps = {
	platform?: SelectPlatform;
	label: string;
	devices: DeviceOption[];
	device?: string;
	onChange?: (id: string | undefined) => void;
};

type LockedDeviceSelectProps = {
	label: string;
	unlocking?: boolean;
	onUnlock?: () => void;
};

const SYSTEM_DEFAULT = "default";

const SYSTEM_DEFAULT_LABEL = "System default";

const DeviceSelect = (props: DeviceSelectProps) => {
	const options = () => {
		return [
			{ value: SYSTEM_DEFAULT, label: SYSTEM_DEFAULT_LABEL },
			...props.devices.map((device) => ({
				value: device.id,
				label: device.label,
			})),
		];
	};

	return (
		<Select
			platform={props.platform}
			label={props.label}
			options={options()}
			value={props.device ?? SYSTEM_DEFAULT}
			placeholder={SYSTEM_DEFAULT_LABEL}
			disabled={props.devices.length === 0 && !props.device}
			onChange={(id) =>
				props.onChange?.(id === SYSTEM_DEFAULT ? undefined : id)
			}
		/>
	);
};

const LockedDeviceSelect = (props: LockedDeviceSelectProps) => {
	const id = createUniqueId();

	return (
		<div class="flex w-full flex-col gap-2">
			<span
				id={`${id}-label`}
				class="text-sm font-medium text-muted-foreground"
			>
				{props.label}
			</span>
			<Button
				id={`${id}-button`}
				variant="secondary"
				block
				loading={props.unlocking}
				aria-labelledby={`${id}-label ${id}-button`}
				class="h-10"
				onClick={() => props.onUnlock?.()}
			>
				Choose a device
			</Button>
		</div>
	);
};

const percent = (value: number) => {
	return `${Math.round(value)}%`;
};

const VOLUME_MARKS = [{ value: 100 }];

export const VoiceVideoSettings = (props: VoiceVideoSettingsProps) => {
	const preview = createSlot(() => props.cameraPreview);

	const previewState = () => {
		return props.cameraPreviewState ?? "idle";
	};

	return (
		<SettingsPage class={props.class}>
			<SettingsField>
				<Show
					when={!props.devicesLocked}
					fallback={
						<LockedDeviceSelect
							label="Microphone"
							unlocking={props.devicesUnlocking}
							onUnlock={props.onUnlockDevices}
						/>
					}
				>
					<DeviceSelect
						platform={props.platform}
						label="Microphone"
						devices={props.microphones}
						device={props.microphone}
						onChange={props.onMicrophoneChange}
					/>
				</Show>
				<Slider
					label="Microphone volume"
					showValue
					formatValue={percent}
					minValue={0}
					maxValue={MAX_DEVICE_VOLUME}
					step={1}
					marks={VOLUME_MARKS}
					value={[props.inputVolume]}
					onChange={(values) => props.onInputVolumeChange?.(values[0] ?? 0)}
				/>
				<div class="flex flex-col gap-2">
					<div class="flex min-w-0 items-center gap-3">
						<Button
							variant={props.micTest === "running" ? "primary" : "secondary"}
							loading={props.micTest === "starting"}
							aria-pressed={props.micTest === "running"}
							class="w-36 shrink-0"
							onClick={() => props.onMicTestToggle?.()}
						>
							{props.micTest === "running" ? "Stop test" : "Test microphone"}
						</Button>
						<MicLevelMeter
							level={props.micLevel}
							active={props.micTest === "running"}
						/>
					</div>
					<div class="grid text-xs text-muted-foreground *:col-start-1 *:row-start-1">
						<p class={cx(props.devicesLocked && "invisible")}>
							Speak to see how loud you are. Nobody else hears the test.
						</p>
						<p class={cx(!props.devicesLocked && "invisible")}>
							Colibri needs microphone access to list your devices.
						</p>
					</div>
				</div>
			</SettingsField>

			<Show when={props.speakers || props.outputVolume !== undefined}>
				<SettingsField>
					<Show when={props.speakers}>
						{(speakers) => (
							<Show
								when={!props.devicesLocked}
								fallback={
									<LockedDeviceSelect
										label="Speaker"
										unlocking={props.devicesUnlocking}
										onUnlock={props.onUnlockDevices}
									/>
								}
							>
								<DeviceSelect
									platform={props.platform}
									label="Speaker"
									devices={speakers()}
									device={props.speaker}
									onChange={props.onSpeakerChange}
								/>
							</Show>
						)}
					</Show>
					<Show when={props.outputVolume !== undefined}>
						<Slider
							label="Speaker volume"
							showValue
							formatValue={percent}
							minValue={0}
							maxValue={MAX_DEVICE_VOLUME}
							step={1}
							marks={VOLUME_MARKS}
							value={[props.outputVolume ?? 0]}
							onChange={(values) =>
								props.onOutputVolumeChange?.(values[0] ?? 0)
							}
						/>
					</Show>
					<Show when={!props.speakers}>
						<p class="text-xs text-muted-foreground">
							Your system chooses the speaker on this device.
						</p>
					</Show>
				</SettingsField>
			</Show>

			<ListGroup label="Sound">
				<ToggleRow
					title="Noise suppression"
					description="Removes background noise like fans, hum and typing before others hear you."
					checked={props.noiseSuppression}
					onChange={(checked) => props.onNoiseSuppressionChange?.(checked)}
				/>
				<ToggleRow
					title="Voice gate"
					description="Mutes your microphone between sentences, so silence stays silent."
					checked={props.voiceGate}
					onChange={(checked) => props.onVoiceGateChange?.(checked)}
				/>
			</ListGroup>

			<ListGroup label="Voice channels">
				<ToggleRow
					title="Confirm before joining"
					description="Opening a voice channel shows who's there. Press Join to connect."
					checked={props.confirmJoin}
					onChange={(checked) => props.onConfirmJoinChange?.(checked)}
				/>
				<ToggleRow
					title="Show people without video"
					description="Keeps everyone in the call grid, even with their camera off."
					checked={props.showNonVideoParticipants}
					onChange={(checked) =>
						props.onShowNonVideoParticipantsChange?.(checked)
					}
				/>
				<ToggleRow
					title="Show your own camera"
					description="Shows your camera in the call grid next to everyone else."
					checked={props.showOwnCamera}
					onChange={(checked) => props.onShowOwnCameraChange?.(checked)}
				/>
			</ListGroup>

			<Show when={props.cameras}>
				{(cameras) => (
					<SettingsField>
						<DeviceSelect
							platform={props.platform}
							label="Camera"
							devices={cameras()}
							device={props.camera}
							onChange={props.onCameraChange}
						/>
						<div
							data-camera-preview={previewState()}
							class="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-control bg-secondary"
						>
							<Show when={preview.has()}>
								<div
									class={cx(
										"absolute inset-0 [&>video]:size-full [&>video]:object-cover",
										previewState() !== "ready" && "invisible",
									)}
								>
									{preview()}
								</div>
							</Show>
							<Switch>
								<Match when={previewState() === "idle"}>
									<span class="flex flex-col items-center gap-3 px-6 text-center">
										<span class="text-sm text-muted-foreground">
											Check how you look before you turn your camera on in a
											call. Only you see the preview.
										</span>
										<Button
											variant="secondary"
											onClick={() => props.onCameraPreviewToggle?.()}
										>
											Preview camera
										</Button>
									</span>
								</Match>
								<Match when={previewState() === "loading"}>
									<span class="flex items-center gap-2 text-sm text-muted-foreground">
										<Spinner size={16} />
										Starting your camera...
									</span>
								</Match>
								<Match when={previewState() === "error"}>
									<span class="flex flex-col items-center gap-3 px-6 text-center">
										<span role="alert" class="text-sm text-destructive">
											{props.cameraError ?? "Your camera couldn't start."}
										</span>
										<Button
											variant="secondary"
											onClick={() => props.onCameraPreviewToggle?.()}
										>
											Try again
										</Button>
									</span>
								</Match>
								<Match when={previewState() === "ready"}>
									<Button
										variant="secondary"
										aria-pressed="true"
										class="absolute right-3 bottom-3"
										onClick={() => props.onCameraPreviewToggle?.()}
									>
										Stop preview
									</Button>
								</Match>
							</Switch>
						</div>
					</SettingsField>
				)}
			</Show>

			<Show when={props.screenShare}>
				{(screen) => (
					<SettingsField label="Screen sharing">
						<div class="grid grid-cols-1 gap-4 @min-[480px]/settings:grid-cols-2">
							<Select
								platform={props.platform}
								label="Resolution"
								options={SCREEN_SHARE_RESOLUTIONS.map((resolution) => ({
									value: resolution,
									label: screenShareResolutionLabel(resolution),
								}))}
								value={screen().resolution}
								onChange={(value) =>
									props.onScreenShareChange?.({
										resolution: value as ScreenShareResolution,
									})
								}
							/>
							<Show when={screen().framerate}>
								{(framerate) => (
									<Select
										platform={props.platform}
										label="Frame rate"
										options={SCREEN_SHARE_FRAMERATES.map((option) => ({
											value: String(option),
											label: screenShareFramerateLabel(option),
										}))}
										value={String(framerate())}
										onChange={(value) =>
											props.onScreenShareChange?.({
												framerate: Number(value) as ScreenShareFramerate,
											})
										}
									/>
								)}
							</Show>
						</div>
						<p class="text-xs text-muted-foreground">
							Higher settings look sharper and smoother, but need a faster
							connection.
						</p>
						<Show when={screen().shareAudio !== undefined}>
							<ListGroup>
								<ToggleRow
									title="Share sound"
									description="Others hear what's playing on your screen."
									checked={screen().shareAudio}
									onChange={(checked) =>
										props.onScreenShareChange?.({ shareAudio: checked })
									}
								/>
							</ListGroup>
						</Show>
						<Show when={props.screenCodec}>
							{(codec) => (
								<ScreenCodecSetting platform={props.platform} codec={codec()} />
							)}
						</Show>
					</SettingsField>
				)}
			</Show>
		</SettingsPage>
	);
};
