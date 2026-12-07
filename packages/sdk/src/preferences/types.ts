import type { social } from "@colibri-social/lexicons";
import type { Datetime, Did, GifView, SpaceRef } from "../types.js";

export type PreferencesWire = social.colibri.beta.actor.defs.Preferences;
export type MuteWire = social.colibri.beta.actor.defs.Mute;

export type ClientPreferencesWire =
	social.colibri.beta.actor.defs.ClientPreferences;

export type ComposerStateWire = social.colibri.beta.actor.defs.ComposerState;

export const NOTIFICATION_LEVELS = [
	"all",
	"mentionsAndReplies",
	"nothing",
] as const;

export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];

export const LISTENING_SOURCES = [
	"all",
	"teal.fm",
	"rocksky.app",
	"atradio.fm",
] as const;

export type ListeningSource = (typeof LISTENING_SOURCES)[number];

export const THEMES = ["system", "dark", "light"] as const;

export type Theme = (typeof THEMES)[number];

export const REDUCE_MOTION_CHOICES = ["system", "on", "off"] as const;

export type ReduceMotion = (typeof REDUCE_MOTION_CHOICES)[number];

export const BLUESKY_CLIENTS = [
	"anisota",
	"blacksky",
	"bluesky",
	"deer",
	"mu",
	"northsky",
	"witchsky",
	"custom",
] as const;

export type BlueskyClient = (typeof BLUESKY_CLIENTS)[number];

export const RECORD_EXPLORERS = ["pdsls", "atprotoAt"] as const;

export type RecordExplorer = (typeof RECORD_EXPLORERS)[number];

export type MuteSubject =
	| { kind: "actor"; did: Did }
	| { kind: "channel"; channel: SpaceRef }
	| { kind: "thread"; thread: SpaceRef };

export type Mute = { subject: MuteSubject; createdAt: Datetime };

export type Block = { subject: Did; createdAt: Datetime };

export type LeftThread = { thread: SpaceRef; leftAt: Datetime };

export const INBOX_PRESENTATIONS = ["popover", "modal"] as const;

export type InboxPresentation = (typeof INBOX_PRESENTATIONS)[number];

export const GIF_LOOP_LIMITS = [1, 2, 3, 5] as const;

export const SOUND_GROUPS = ["ping", "presence", "mic", "video"] as const;

export type SoundGroup = (typeof SOUND_GROUPS)[number];

export type SoundVolumes = Record<SoundGroup, number>;

export const DEFAULT_SOUND_VOLUMES: SoundVolumes = {
	ping: 50,
	presence: 100,
	mic: 100,
	video: 100,
};

export type ClientPreferences = Omit<
	ClientPreferencesWire,
	"$type" | "controls" | "voiceView" | "soundVolumes"
> & {
	controls?: Omit<NonNullable<ClientPreferencesWire["controls"]>, "$type">;
	voiceView?: Omit<NonNullable<ClientPreferencesWire["voiceView"]>, "$type">;
	soundVolumes?: Partial<SoundVolumes>;
	errorReports?: boolean;
};

export type EmojiUse = { count: number; lastUsed: number };

export type ComposerState = {
	emojiUsage: Record<string, EmojiUse>;
	skinTone: number;
	recentGifs: GifView[];
};

export type Preferences = {
	notificationLevel: NotificationLevel;
	communityOrder: Did[];
	shareActivity: boolean;
	listeningSource: ListeningSource;
	gifFavorites: GifView[];
	mutes: Mute[];
	blocks: Block[];
	leftThreads: LeftThread[];
	spaceLevels: Readonly<Record<string, NotificationLevel>>;
	spaceModeration: Readonly<Record<string, boolean>>;
	client: ClientPreferences;
	composer: ComposerState;
};

export const SETTINGS_FIELDS = [
	"notificationLevel",
	"communityOrder",
	"shareActivity",
	"listeningSource",
	"gifFavorites",
] as const;

type SettingsRecord = Pick<Preferences, (typeof SETTINGS_FIELDS)[number]>;

export type SettingsChange = Partial<
	SettingsRecord & Pick<Preferences, "client" | "composer">
>;

export type MuteRecord = { rkey: string; mute: Mute };

export type BlockRecord = { rkey: string; block: Block };

export type PreferenceBackend = {
	load: () => Promise<Preferences>;
	putSettings: (
		current: Preferences,
		change: SettingsChange,
	) => Promise<Preferences>;
	putSpaceLevel: (
		community: Did,
		level: NotificationLevel | undefined,
	) => Promise<Preferences>;
	putSpaceModeration: (
		community: Did,
		hideModeratedMessages: boolean | undefined,
	) => Promise<Preferences>;
	listMutes: () => Promise<MuteRecord[]>;
	createMute: (rkey: string, mute: Mute) => Promise<void>;
	deleteMute: (rkey: string) => Promise<void>;
	putMutes: (mutes: Mute[]) => Promise<Preferences>;
	listBlocks: () => Promise<BlockRecord[]>;
	createBlock: (rkey: string, block: Block) => Promise<void>;
	deleteBlock: (rkey: string) => Promise<void>;
	putBlocks: (blocks: Block[]) => Promise<Preferences>;
	putLeftThreads: (leftThreads: LeftThread[]) => Promise<Preferences>;
};

export const DEFAULT_COMPOSER: ComposerState = {
	emojiUsage: {},
	skinTone: 0,
	recentGifs: [],
};

export const DEFAULT_PREFERENCES: Preferences = {
	notificationLevel: "mentionsAndReplies",
	communityOrder: [],
	shareActivity: false,
	listeningSource: "all",
	gifFavorites: [],
	mutes: [],
	blocks: [],
	leftThreads: [],
	spaceLevels: {},
	spaceModeration: {},
	client: {},
	composer: DEFAULT_COMPOSER,
};
