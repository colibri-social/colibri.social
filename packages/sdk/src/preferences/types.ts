import type { social } from "@colibri-social/lexicons";
import type { Datetime, Did, GifView, SpaceRef } from "../types.js";

/**
 * The AppView's preferences shape, before decoding.
 */
export type PreferencesWire = social.colibri.beta.actor.defs.Preferences;
export type MuteWire = social.colibri.beta.actor.defs.Mute;

export type ClientPreferencesWire =
	social.colibri.beta.actor.defs.ClientPreferences;

export type ComposerStateWire = social.colibri.beta.actor.defs.ComposerState;

/**
 * Which messages notify: all of them, mentions and replies, or none.
 */
export const NOTIFICATION_LEVELS = [
	"all",
	"mentionsAndReplies",
	"nothing",
] as const;

export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];

/**
 * Where the listening status comes from: any source, or one service.
 */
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

/**
 * How times show: following the device and region, or a fixed hour cycle.
 */
export const TIME_FORMATS = ["auto", "12h", "24h"] as const;

export type TimeFormat = (typeof TIME_FORMATS)[number];

/**
 * How numeric dates show: following the region, or a fixed field order.
 */
export const DATE_FORMATS = ["auto", "iso", "dayFirst", "monthFirst"] as const;

export type DateFormat = (typeof DATE_FORMATS)[number];

/**
 * Bluesky clients that profile links can open in.
 */
export const BLUESKY_CLIENTS = [
	"anisota",
	"blacksky",
	"bluesky",
	"mu",
	"northsky",
	"parfait",
	"witchsky",
	"custom",
] as const;

export type BlueskyClient = (typeof BLUESKY_CLIENTS)[number];

/**
 * Sites that record links can open in.
 */
export const RECORD_EXPLORERS = ["pdsls", "atprotoAt"] as const;

export type RecordExplorer = (typeof RECORD_EXPLORERS)[number];

/**
 * What a mute silences: an account, a channel or a thread.
 */
export type MuteSubject =
	| { kind: "actor"; did: Did }
	| { kind: "channel"; channel: SpaceRef }
	| { kind: "thread"; thread: SpaceRef };

export type Mute = { subject: MuteSubject; createdAt: Datetime };

/**
 * A blocked account.
 */
export type Block = { subject: Did; createdAt: Datetime };

/**
 * A thread the account left, and when.
 */
export type LeftThread = { thread: SpaceRef; leftAt: Datetime };

export const INBOX_PRESENTATIONS = ["popover", "modal"] as const;

export type InboxPresentation = (typeof INBOX_PRESENTATIONS)[number];

export const GIF_LOOP_LIMITS = [1, 2, 3, 5] as const;

/**
 * Groups of interface sounds with their own volume.
 */
export const SOUND_GROUPS = ["ping", "presence", "mic", "video"] as const;

export type SoundGroup = (typeof SOUND_GROUPS)[number];

export type SoundVolumes = Record<SoundGroup, number>;

/**
 * Default volume per sound group, from 0 to 100.
 */
export const DEFAULT_SOUND_VOLUMES: SoundVolumes = {
	ping: 50,
	presence: 100,
	mic: 100,
	video: 100,
};

/**
 * Settings that only clients use, such as the theme and sound volumes.
 */
export type ClientPreferences = Omit<
	ClientPreferencesWire,
	"$type" | "controls" | "voiceView" | "soundVolumes"
> & {
	controls?: Omit<NonNullable<ClientPreferencesWire["controls"]>, "$type">;
	voiceView?: Omit<NonNullable<ClientPreferencesWire["voiceView"]>, "$type">;
	soundVolumes?: Partial<SoundVolumes>;
	errorReports?: boolean;
	timeFormat?: string;
	dateFormat?: string;
};

/**
 * How often an emoji was used and when last, as a Unix time in
 * milliseconds.
 */
export type EmojiUse = { count: number; lastUsed: number };

/**
 * Composer data that syncs between devices: emoji usage, skin tone and
 * recent GIFs.
 */
export type ComposerState = {
	emojiUsage: Record<string, EmojiUse>;
	skinTone: number;
	recentGifs: GifView[];
};

/**
 * An account's decoded preferences. `spaceLevels` and `spaceModeration`
 * hold per-Space overrides, keyed by Space DID. `emojiPackOrder` holds the
 * URIs of own and followed emoji packs in the order the account chose.
 */
export type Preferences = {
	notificationLevel: NotificationLevel;
	communityOrder: Did[];
	emojiPackOrder: string[];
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

/**
 * The fields stored together in the settings record.
 */
export const SETTINGS_FIELDS = [
	"notificationLevel",
	"communityOrder",
	"emojiPackOrder",
	"shareActivity",
	"listeningSource",
	"gifFavorites",
] as const;

type SettingsRecord = Pick<Preferences, (typeof SETTINGS_FIELDS)[number]>;

/**
 * A partial update for `putSettings`.
 */
export type SettingsChange = Partial<
	SettingsRecord & Pick<Preferences, "client" | "composer">
>;

/**
 * A mute with its record key.
 */
export type MuteRecord = { rkey: string; mute: Mute };

/**
 * A block with its record key.
 */
export type BlockRecord = { rkey: string; block: Block };

/**
 * Where preferences are read from and written to. `RemotePreferences` is
 * the AppView-backed implementation.
 */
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

/**
 * The preferences of an account that never changed any.
 */
export const DEFAULT_PREFERENCES: Preferences = {
	notificationLevel: "mentionsAndReplies",
	communityOrder: [],
	emojiPackOrder: [],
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
