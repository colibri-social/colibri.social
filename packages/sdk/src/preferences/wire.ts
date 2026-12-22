import type { Datetime, Did, GifView, SpaceRef } from "../types.js";
import {
	type Block,
	type ClientPreferences,
	type ClientPreferencesWire,
	type ComposerState,
	type ComposerStateWire,
	DEFAULT_COMPOSER,
	DEFAULT_PREFERENCES,
	type EmojiUse,
	type LeftThread,
	LISTENING_SOURCES,
	type ListeningSource,
	type Mute,
	type MuteSubject,
	type MuteWire,
	NOTIFICATION_LEVELS,
	type NotificationLevel,
	type Preferences,
	type PreferencesWire,
	type SettingsChange,
} from "./types.js";

const MUTED_ACTOR = "social.colibri.beta.actor.defs#mutedActor";
const MUTED_CHANNEL = "social.colibri.beta.actor.defs#mutedChannel";
const MUTED_THREAD = "social.colibri.beta.actor.defs#mutedThread";

/**
 * Returns a stable key for a mute subject, for deduplication.
 */
export const muteKey = (subject: MuteSubject): string => {
	if (subject.kind === "actor") return `actor:${subject.did}`;
	if (subject.kind === "thread") return `thread:${subject.thread}`;

	return `channel:${subject.channel}`;
};

const encodeMuteSubject = (subject: MuteSubject) => {
	if (subject.kind === "actor") return { $type: MUTED_ACTOR, did: subject.did };

	if (subject.kind === "thread") {
		return { $type: MUTED_THREAD, thread: subject.thread };
	}

	return { $type: MUTED_CHANNEL, channel: subject.channel };
};

type EncodedMute = {
	subject: ReturnType<typeof encodeMuteSubject>;
	createdAt: Mute["createdAt"];
};

/**
 * Encodes a mute as a record.
 */
export const encodeMute = (mute: Mute): EncodedMute => {
	return {
		subject: encodeMuteSubject(mute.subject),
		createdAt: mute.createdAt,
	};
};

const decodeMuteSubject = (
	subject: { $type?: string } & Record<string, unknown>,
): MuteSubject | undefined => {
	if (subject.$type === MUTED_ACTOR && typeof subject.did === "string") {
		return { kind: "actor", did: subject.did as Did };
	}

	if (subject.$type === MUTED_CHANNEL && typeof subject.channel === "string") {
		return { kind: "channel", channel: subject.channel as SpaceRef };
	}

	if (subject.$type === MUTED_THREAD && typeof subject.thread === "string") {
		return { kind: "thread", thread: subject.thread as SpaceRef };
	}

	return undefined;
};

/**
 * Decodes a mute record. Returns `undefined` for an unknown subject.
 */
export const decodeMute = (
	value: Partial<Pick<MuteWire, "createdAt">> & { subject?: unknown },
): Mute | undefined => {
	if (!value.subject || typeof value.subject !== "object") return undefined;

	const subject = decodeMuteSubject(
		value.subject as { $type?: string } & Record<string, unknown>,
	);

	if (!subject) return undefined;

	return {
		subject,
		createdAt: (value.createdAt ?? new Date(0).toISOString()) as Datetime,
	};
};

const MAX_EMOJI_USAGE = 50;
/**
 * How many recent GIFs the composer state keeps.
 */
export const MAX_RECENT_GIFS = 24;

const isLevel = (value: unknown): value is NotificationLevel => {
	return (NOTIFICATION_LEVELS as readonly unknown[]).includes(value);
};

const asListeningSource = (value: unknown): ListeningSource => {
	return (LISTENING_SOURCES as readonly unknown[]).includes(value)
		? (value as ListeningSource)
		: DEFAULT_PREFERENCES.listeningSource;
};

const asLevel = (value: string | undefined): NotificationLevel => {
	return isLevel(value) ? value : DEFAULT_PREFERENCES.notificationLevel;
};

const withoutType = <T extends { $type?: string }>(
	value: T,
): Omit<T, "$type"> => {
	const { $type: _, ...rest } = value;

	return rest;
};

const decodeClient = (
	wire: ClientPreferencesWire | undefined,
): ClientPreferences => {
	if (!wire || typeof wire !== "object") return {};

	const { controls, voiceView, ...rest } = withoutType(wire);

	return {
		...rest,
		...(controls ? { controls: withoutType(controls) } : {}),
		...(voiceView ? { voiceView: withoutType(voiceView) } : {}),
	};
};

const EMOJI_USAGE_HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;

const emojiFrecency = (use: EmojiUse, now: number) => {
	return (
		Math.log2(use.count) -
		Math.max(0, now - use.lastUsed) / EMOJI_USAGE_HALF_LIFE_MS
	);
};

/**
 * Keeps the `limit` most used emoji, weighing recent use higher. Usage
 * loses one point in score per week since last use.
 */
export const pruneEmojiUsage = (
	usage: Record<string, EmojiUse>,
	limit = MAX_EMOJI_USAGE,
	now = Date.now(),
): Record<string, EmojiUse> => {
	const entries = Object.entries(usage);

	if (entries.length <= limit) return usage;

	return Object.fromEntries(
		entries
			.map(([emoji, use]) => ({ emoji, use, score: emojiFrecency(use, now) }))
			.sort((a, b) => b.score - a.score || b.use.lastUsed - a.use.lastUsed)
			.slice(0, limit)
			.map((entry) => [entry.emoji, entry.use]),
	);
};

/**
 * Merges usage from several devices, keeping the higher count and the
 * later use per emoji.
 */
export const mergeEmojiUsage = (
	...sources: Record<string, EmojiUse>[]
): Record<string, EmojiUse> => {
	const merged: Record<string, EmojiUse> = {};

	for (const source of sources) {
		for (const [emoji, use] of Object.entries(source)) {
			const known = merged[emoji];

			merged[emoji] = known
				? {
						count: Math.max(known.count, use.count),
						lastUsed: Math.max(known.lastUsed, use.lastUsed),
					}
				: use;
		}
	}

	return merged;
};

/**
 * Merges an incoming composer state into the local one. Emoji usage is
 * merged and everything else comes from `incoming`.
 */
export const mergeComposerUsage = (
	local: ComposerState,
	incoming: ComposerState,
): ComposerState => {
	return {
		...incoming,
		emojiUsage: pruneEmojiUsage(
			mergeEmojiUsage(local.emojiUsage, incoming.emojiUsage),
		),
	};
};

const asSkinTone = (value: unknown) => {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		value >= 0 &&
		value <= 5
		? value
		: DEFAULT_COMPOSER.skinTone;
};

const decodeComposer = (wire: ComposerStateWire | undefined): ComposerState => {
	if (!wire || typeof wire !== "object") return DEFAULT_COMPOSER;

	const emojiUsage: Record<string, EmojiUse> = {};

	for (const entry of wire.emojiUsage ?? []) {
		const lastUsed = Date.parse(entry.lastUsed);

		if (!entry.emoji || !(entry.count >= 1)) continue;

		emojiUsage[entry.emoji] = {
			count: entry.count,
			lastUsed: Number.isNaN(lastUsed) ? 0 : lastUsed,
		};
	}

	return {
		emojiUsage,
		skinTone: asSkinTone(wire.skinTone),
		recentGifs: [...(wire.recentGifs ?? [])] as GifView[],
	};
};

/**
 * Encodes composer state as a record, pruned to the stored limits.
 */
export const encodeComposer = (composer: ComposerState): ComposerStateWire => {
	return {
		emojiUsage: Object.entries(pruneEmojiUsage(composer.emojiUsage)).map(
			([emoji, use]) => ({
				emoji,
				count: Math.max(1, Math.round(use.count)),
				lastUsed: new Date(use.lastUsed).toISOString() as Datetime,
			}),
		),
		skinTone: asSkinTone(composer.skinTone),
		recentGifs: composer.recentGifs.slice(0, MAX_RECENT_GIFS),
	};
};

type SettingsChangeWire = Omit<SettingsChange, "client" | "composer"> & {
	clientPreferences?: ClientPreferences;
	composerState?: ComposerStateWire;
};

/**
 * Encodes a settings change for the AppView.
 */
export const encodeChange = (change: SettingsChange): SettingsChangeWire => {
	const { client, composer, ...settings } = change;

	return {
		...settings,
		...(client ? { clientPreferences: client } : {}),
		...(composer ? { composerState: encodeComposer(composer) } : {}),
	};
};

const decodeSpaceLevels = (
	entries: PreferencesWire["spaceNotifications"],
): Record<string, NotificationLevel> => {
	const levels: Record<string, NotificationLevel> = {};

	for (const entry of entries ?? []) {
		if (isLevel(entry.level)) levels[entry.community] = entry.level;
	}

	return levels;
};

const decodeSpaceModeration = (
	entries: PreferencesWire["spaceModerations"],
): Record<string, boolean> => {
	const options: Record<string, boolean> = {};

	for (const entry of entries ?? []) {
		if (typeof entry.hideModeratedMessages === "boolean") {
			options[entry.community] = entry.hideModeratedMessages;
		}
	}

	return options;
};

const isDatetime = (value: unknown): value is Datetime => {
	return typeof value === "string" && !Number.isNaN(Date.parse(value));
};

const decodeLeftThreads = (entries: unknown): LeftThread[] => {
	if (!Array.isArray(entries)) return [];

	return entries.flatMap((entry: { thread?: unknown; leftAt?: unknown }) =>
		entry && typeof entry.thread === "string" && isDatetime(entry.leftAt)
			? [{ thread: entry.thread as SpaceRef, leftAt: entry.leftAt }]
			: [],
	);
};

const isDid = (value: unknown): value is Did => {
	return typeof value === "string" && value.startsWith("did:");
};

/**
 * Decodes a block record. Returns `undefined` when the subject isn't a
 * DID.
 */
export const decodeBlock = (value: unknown): Block | undefined => {
	if (!value || typeof value !== "object") return undefined;

	const { subject, createdAt } = value as {
		subject?: unknown;
		createdAt?: unknown;
	};

	if (!isDid(subject)) return undefined;

	return {
		subject,
		createdAt: isDatetime(createdAt)
			? createdAt
			: (new Date(0).toISOString() as Datetime),
	};
};

const decodeBlocks = (entries: unknown): Block[] => {
	if (!Array.isArray(entries)) return [];

	const seen = new Set<string>();

	return entries.flatMap((entry) => {
		const block = decodeBlock(entry);

		if (!block || seen.has(block.subject)) return [];

		seen.add(block.subject);

		return [block];
	});
};

/**
 * Encodes a block as a record.
 */
export const encodeBlock = (block: Block): Block => {
	return { subject: block.subject, createdAt: block.createdAt };
};

/**
 * Encodes a left thread as a record.
 */
export const encodeLeftThread = (entry: LeftThread): LeftThread => {
	return {
		thread: entry.thread,
		leftAt: entry.leftAt,
	};
};

/**
 * Decodes the AppView's preferences. Unknown or missing values fall back to
 * `DEFAULT_PREFERENCES`.
 */
export const fromWire = (wire: Partial<PreferencesWire>): Preferences => {
	return {
		notificationLevel: asLevel(wire.notificationLevel),
		communityOrder: [...(wire.communityOrder ?? [])] as Did[],
		emojiPackOrder: [...(wire.emojiPackOrder ?? [])],
		shareActivity: wire.shareActivity ?? DEFAULT_PREFERENCES.shareActivity,
		listeningSource: asListeningSource(wire.listeningSource),
		gifFavorites: [...(wire.gifFavorites ?? [])] as GifView[],
		mutes: (wire.mutes ?? []).flatMap((entry) => {
			const mute = decodeMute(entry);

			return mute ? [mute] : [];
		}),
		blocks: decodeBlocks(wire.blocks),
		leftThreads: decodeLeftThreads(wire.leftThreads),
		spaceLevels: decodeSpaceLevels(wire.spaceNotifications),
		spaceModeration: decodeSpaceModeration(wire.spaceModerations),
		client: decodeClient(wire.clientPreferences),
		composer: decodeComposer(wire.composerState),
	};
};
