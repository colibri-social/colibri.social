import type { Did } from "@colibri-social/sdk";
import {
	BLUESKY_CLIENTS,
	type BlueskyClient,
	type ClientPreferences,
	DATE_FORMATS,
	type DateFormat,
	DEFAULT_SOUND_VOLUMES,
	GIF_LOOP_LIMITS,
	INBOX_PRESENTATIONS,
	type InboxPresentation,
	RECORD_EXPLORERS,
	REDUCE_MOTION_CHOICES,
	type RecordExplorer,
	type ReduceMotion,
	type SoundGroup,
	type SoundVolumes,
	THEMES,
	type Theme,
	TIME_FORMATS,
	type TimeFormat,
} from "@colibri-social/sdk/preferences";
import type { ControlsPreferences } from "../source";

export type ResolvedClient = {
	theme: Theme;
	messagePreviews: boolean;
	linkEmbedsByDefault: boolean;
	warnOnExternalLinks: boolean;
	quietLargeSpaces: boolean;
	blueskyClient: BlueskyClient | undefined;
	customBlueskyClientBase: string;
	developerMode: boolean;
	errorReports: boolean;
	recordExplorer: RecordExplorer;
	hideModeratedMessages: boolean;
	inboxPresentation: InboxPresentation;
	gifLoopLimit: number | undefined;
	autoplayGifs: boolean;
	reduceMotion: ReduceMotion;
	timeFormat: TimeFormat;
	dateFormat: DateFormat;
	soundVolumes: SoundVolumes;
	controls: {
		swipeLeftAction: ControlsPreferences["swipeLeftAction"];
		doubleTapEnabled: boolean;
		doubleTapAction: ControlsPreferences["doubleTapAction"];
		doubleTapReactionEmoji: string;
		doubleTapReactionCustomEmoji: string | undefined;
	};
	voiceView: {
		confirmJoin: boolean;
		showNonVideoParticipants: boolean;
		showOwnCamera: boolean;
	};
	experiments: string[];
	dismissedLegacyCommunities: Did[];
};

const oneOf = <T extends string>(
	allowed: readonly T[],
	value: string | undefined,
	fallback: T,
): T => {
	return (allowed as readonly string[]).includes(value ?? "")
		? (value as T)
		: fallback;
};

const volumeOf = (value: unknown, fallback: number): number => {
	return typeof value === "number" && Number.isFinite(value)
		? Math.min(100, Math.max(0, Math.round(value)))
		: fallback;
};

const soundVolumesOf = (client: ClientPreferences): SoundVolumes => {
	const saved = client.soundVolumes ?? {};

	const legacy = (group: Exclude<SoundGroup, "ping">) => {
		return volumeOf(client.soundVolume, DEFAULT_SOUND_VOLUMES[group]);
	};

	return {
		ping: volumeOf(saved.ping, DEFAULT_SOUND_VOLUMES.ping),
		presence: volumeOf(saved.presence, legacy("presence")),
		mic: volumeOf(saved.mic, legacy("mic")),
		video: volumeOf(saved.video, legacy("video")),
	};
};

export const resolveClient = (
	client: ClientPreferences,
	defaults: ControlsPreferences,
): ResolvedClient => {
	return {
		theme: oneOf(THEMES, client.theme, "system"),
		messagePreviews: client.messagePreviews ?? defaults.showMessagePreviews,
		linkEmbedsByDefault: client.linkEmbedsByDefault ?? true,
		warnOnExternalLinks: client.warnOnExternalLinks ?? true,
		quietLargeSpaces: client.quietLargeSpaces ?? true,
		blueskyClient: (BLUESKY_CLIENTS as readonly string[]).includes(
			client.blueskyClient ?? "",
		)
			? (client.blueskyClient as BlueskyClient)
			: undefined,
		customBlueskyClientBase: client.customBlueskyClientBase ?? "",
		developerMode: client.developerMode ?? defaults.developerMode,
		errorReports: client.errorReports ?? true,
		recordExplorer: oneOf(RECORD_EXPLORERS, client.recordExplorer, "pdsls"),
		hideModeratedMessages: client.hideModeratedMessages ?? false,
		inboxPresentation: oneOf(
			INBOX_PRESENTATIONS,
			client.inboxPresentation,
			"popover",
		),
		gifLoopLimit: (GIF_LOOP_LIMITS as readonly number[]).includes(
			client.gifLoopLimit ?? 0,
		)
			? client.gifLoopLimit
			: undefined,
		autoplayGifs: client.autoplayGifs ?? true,
		reduceMotion: oneOf(REDUCE_MOTION_CHOICES, client.reduceMotion, "system"),
		timeFormat: oneOf(TIME_FORMATS, client.timeFormat, "auto"),
		dateFormat: oneOf(DATE_FORMATS, client.dateFormat, "auto"),
		soundVolumes: soundVolumesOf(client),
		controls: {
			swipeLeftAction: oneOf(
				["members", "threads", "reply"],
				client.controls?.swipeLeftAction,
				defaults.swipeLeftAction,
			),
			doubleTapEnabled:
				client.controls?.doubleTapEnabled ?? defaults.doubleTapEnabled,
			doubleTapAction: oneOf(
				["react", "editOrReply"],
				client.controls?.doubleTapAction,
				defaults.doubleTapAction,
			),
			doubleTapReactionEmoji:
				client.controls?.doubleTapReactionEmoji ??
				defaults.doubleTapReactionEmoji,
			doubleTapReactionCustomEmoji:
				client.controls?.doubleTapReactionCustomEmoji,
		},
		voiceView: {
			confirmJoin: client.voiceView?.confirmJoin ?? defaults.confirmVoiceJoin,
			showNonVideoParticipants:
				client.voiceView?.showNonVideoParticipants ?? true,
			showOwnCamera: client.voiceView?.showOwnCamera ?? true,
		},
		experiments: [...(client.experiments ?? [])],
		dismissedLegacyCommunities: [...(client.dismissedLegacyCommunities ?? [])],
	};
};

export const controlsOf = (client: ResolvedClient): ControlsPreferences => {
	return {
		showMessagePreviews: client.messagePreviews,
		swipeLeftAction: client.controls.swipeLeftAction,
		doubleTapEnabled: client.controls.doubleTapEnabled,
		doubleTapAction: client.controls.doubleTapAction,
		doubleTapReactionEmoji: client.controls.doubleTapReactionEmoji,
		doubleTapReactionCustomEmoji: client.controls.doubleTapReactionCustomEmoji,
		developerMode: client.developerMode,
		confirmVoiceJoin: client.voiceView.confirmJoin,
	};
};

type CustomEmojiUri = NonNullable<
	NonNullable<ClientPreferences["controls"]>["doubleTapReactionCustomEmoji"]
>;

const isCustomEmojiUri = (value: string): value is CustomEmojiUri => {
	return value.startsWith("at://") || value.startsWith("at:space/");
};

export const doubleTapReactionChange = (
	emoji: string,
	uri?: string,
): ClientPreferences => {
	if (uri !== undefined) {
		return isCustomEmojiUri(uri)
			? { controls: { doubleTapReactionCustomEmoji: uri } }
			: {};
	}

	return {
		controls: {
			doubleTapReactionEmoji: emoji,
			doubleTapReactionCustomEmoji: undefined,
		},
	};
};

export const clientChangeOf = (
	next: Partial<ControlsPreferences>,
): ClientPreferences => {
	const controls: NonNullable<ClientPreferences["controls"]> = {};

	if (next.swipeLeftAction !== undefined) {
		controls.swipeLeftAction = next.swipeLeftAction;
	}

	if (next.doubleTapEnabled !== undefined) {
		controls.doubleTapEnabled = next.doubleTapEnabled;
	}

	if (next.doubleTapAction !== undefined) {
		controls.doubleTapAction = next.doubleTapAction;
	}

	if (next.doubleTapReactionEmoji !== undefined) {
		controls.doubleTapReactionEmoji = next.doubleTapReactionEmoji;
	}

	return {
		...(next.showMessagePreviews !== undefined
			? { messagePreviews: next.showMessagePreviews }
			: {}),
		...(next.developerMode !== undefined
			? { developerMode: next.developerMode }
			: {}),
		...(next.confirmVoiceJoin !== undefined
			? { voiceView: { confirmJoin: next.confirmVoiceJoin } }
			: {}),
		...(Object.keys(controls).length > 0 ? { controls } : {}),
	};
};

export const mergeClient = (
	current: ClientPreferences,
	change: ClientPreferences,
): ClientPreferences => {
	return {
		...current,
		...change,
		...(change.controls
			? { controls: { ...current.controls, ...change.controls } }
			: {}),
		...(change.voiceView
			? { voiceView: { ...current.voiceView, ...change.voiceView } }
			: {}),
		...(change.soundVolumes
			? { soundVolumes: { ...current.soundVolumes, ...change.soundVolumes } }
			: {}),
	};
};
