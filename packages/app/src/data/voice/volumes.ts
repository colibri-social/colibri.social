import { createRoot } from "solid-js";
import { DEVICE_KEYS, devicePref } from "../device-prefs";
import { MAX_VOLUME } from "../voice-settings";

export type VolumeChannel = "voice" | "stream";

type ParticipantVolume = Partial<Record<VolumeChannel, number>> & {
	streamMuted?: boolean;
};

export type ParticipantVolumes = Readonly<Record<string, ParticipantVolume>>;

const DEFAULT_PARTICIPANT_VOLUME = 100;

const isVolume = (value: unknown) => {
	return (
		value === undefined ||
		(typeof value === "number" && value >= 0 && value <= MAX_VOLUME)
	);
};

export const isParticipantVolumes = (
	value: unknown,
): value is ParticipantVolumes => {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}

	return Object.values(value).every((entry) => {
		if (typeof entry !== "object" || entry === null) return false;

		const volume = entry as Record<string, unknown>;

		return (
			isVolume(volume.voice) &&
			isVolume(volume.stream) &&
			(volume.streamMuted === undefined ||
				typeof volume.streamMuted === "boolean")
		);
	});
};

export const clampVolume = (value: number) => {
	return Math.max(0, Math.min(MAX_VOLUME, Math.round(value)));
};

export const volumeOf = (
	volumes: ParticipantVolumes,
	did: string,
	channel: VolumeChannel,
) => {
	return volumes[did]?.[channel] ?? DEFAULT_PARTICIPANT_VOLUME;
};

export const streamMutedOf = (volumes: ParticipantVolumes, did: string) => {
	return volumes[did]?.streamMuted === true;
};

export const playbackVolumeOf = (
	volumes: ParticipantVolumes,
	did: string,
	channel: VolumeChannel,
) => {
	return channel === "stream" && streamMutedOf(volumes, did)
		? 0
		: volumeOf(volumes, did, channel);
};

const withEntry = (
	volumes: ParticipantVolumes,
	did: string,
	entry: ParticipantVolume,
): ParticipantVolumes => {
	const next = { ...volumes };

	if (Object.keys(entry).length === 0) delete next[did];
	else next[did] = entry;

	return next;
};

export const withVolume = (
	volumes: ParticipantVolumes,
	did: string,
	channel: VolumeChannel,
	value: number,
): ParticipantVolumes => {
	const nextValue = clampVolume(value);
	const entry: ParticipantVolume = { ...volumes[did] };

	if (nextValue === DEFAULT_PARTICIPANT_VOLUME) delete entry[channel];
	else entry[channel] = nextValue;

	return withEntry(volumes, did, entry);
};

export const withStreamMuted = (
	volumes: ParticipantVolumes,
	did: string,
	muted: boolean,
): ParticipantVolumes => {
	const entry: ParticipantVolume = { ...volumes[did] };

	if (muted) entry.streamMuted = true;
	else delete entry.streamMuted;

	return withEntry(volumes, did, entry);
};

export const loudnessGain = (percent: number) => {
	return Math.max(0, percent / 100) ** 2;
};

export const playbackGain = (output: number, participant: number) => {
	return loudnessGain(output) * loudnessGain(participant);
};

const createParticipantVolumes = () => {
	const [volumes, setVolumes] = devicePref<ParticipantVolumes>(
		DEVICE_KEYS.voiceVolumes,
		{},
		isParticipantVolumes,
	);

	return {
		volumes,
		volume: (did: string, channel: VolumeChannel) =>
			volumeOf(volumes(), did, channel),
		setVolume: (did: string, channel: VolumeChannel, value: number) =>
			setVolumes(withVolume(volumes(), did, channel, value)),
		streamMuted: (did: string) => streamMutedOf(volumes(), did),
		setStreamMuted: (did: string, muted: boolean) =>
			setVolumes(withStreamMuted(volumes(), did, muted)),
	};
};

type ParticipantVolumeStore = ReturnType<typeof createParticipantVolumes>;

let shared: ParticipantVolumeStore | undefined;

export const participantVolumes = () => {
	shared ??= createRoot(() => createParticipantVolumes());

	return shared;
};
