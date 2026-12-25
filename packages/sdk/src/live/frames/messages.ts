import {
	frameIs,
	type ServerFrame,
	sameSpaceRecordRef,
} from "@colibri-social/lib";
import { type LiveEvent, MESSAGE_COLLECTION } from "../../events.js";
import { fromWire } from "../../preferences/wire.js";
import type {
	Datetime,
	MessageView,
	NotificationView,
	Presence,
	ThreadView,
	VoiceState,
} from "../../types.js";
import { asDid, asSpace, CHANGE, known, TOGGLE } from "./shared.js";

const RATE_LIMIT_SCOPES = ["channel", "space", "global"] as const;

const messageEvents = (
	frame: Extract<ServerFrame, { $type: `${string}#messageEvent` }>,
): LiveEvent[] => {
	const event = known(frame.event, CHANGE);
	const message = frame.message as MessageView | undefined;
	const rkey = message?.rkey ?? frame.subject?.rkey;

	if (!event) return [];
	if (event !== "delete" && !message) return [];
	if (event === "delete" && !rkey) return [];

	return [
		{
			$type: "messageEvent",
			event,
			channel: asSpace(frame.channel),
			...(message ? { message } : {}),
			...(rkey ? { rkey } : {}),
			...(frame.imported ? { imported: true as const } : {}),
		},
	];
};

const voiceEvents = (
	frame: Extract<ServerFrame, { $type: `${string}#voiceEvent` }>,
): LiveEvent[] => {
	if (frame.event === "speaking") {
		return [
			{
				$type: "voiceActivityEvent",
				did: asDid(frame.did),
				speaking: frame.speaking ?? false,
			},
		];
	}

	const did = asDid(frame.did);
	const channel = asSpace(frame.channel);

	if (frame.event === "leave") {
		return [
			{ $type: "voiceStateEvent", did, channel },
			{ $type: "voiceActivityEvent", did, speaking: false },
		];
	}

	if (frame.event === "join" || frame.event === "update") {
		const voice = (frame.voice as VoiceState | undefined) ?? { channel };

		return [{ $type: "voiceStateEvent", did, channel, voice }];
	}

	return [];
};

export const messageFrameEvents = (
	frame: ServerFrame,
): LiveEvent[] | undefined => {
	if (frameIs(frame, "messageEvent")) return messageEvents(frame);

	if (frameIs(frame, "historyEvent")) {
		return [
			{
				$type: "historyEvent",
				channel: asSpace(frame.channel),
				oldest: frame.oldest,
				newest: frame.newest,
			},
		];
	}

	if (frameIs(frame, "rateLimited")) {
		const scope = known(frame.scope, RATE_LIMIT_SCOPES);

		if (!scope) return [];

		return [
			{
				$type: "rateLimitedEvent",
				channel: asSpace(frame.space),
				collection: frame.collection,
				rkey: frame.rkey,
				scope,
				windowMs: frame.windowMs,
				limit: frame.limit,
			},
		];
	}

	if (frameIs(frame, "labelEvent")) {
		if (frame.val === "moved") {
			if (frame.event !== "create") return [];

			return [
				{
					$type: "messagesMovedEvent",
					space: asSpace(frame.space),
					rkeys: [frame.subject.rkey],
				},
			];
		}

		const event = known(frame.event, ["create", "negate"] as const);

		if (!event) return [];

		return [
			{
				$type: "messageLabelEvent",
				event,
				space: asSpace(frame.space),
				subject: { did: asDid(frame.subject.did), rkey: frame.subject.rkey },
				val: frame.val,
				src: asDid(frame.src),
			},
		];
	}

	if (frameIs(frame, "reactionEvent")) {
		const event = known(frame.event, TOGGLE);

		if (!event) return [];

		const { uri } = frame as { uri?: unknown };

		const target = sameSpaceRecordRef(
			frame.channel,
			MESSAGE_COLLECTION,
			typeof uri === "string" ? uri : undefined,
			frame.target,
		);

		if (!target) return [];

		return [
			{
				$type: "reactionEvent",
				event,
				channel: asSpace(frame.channel),
				target: { did: asDid(target.did), rkey: target.rkey },
				emoji: frame.emoji,
				...(frame.customEmoji ? { customEmoji: frame.customEmoji } : {}),
				actor: asDid(frame.actor),
				...(frame.bridged ? { bridged: frame.bridged } : {}),
			},
		];
	}

	if (frameIs(frame, "typingEvent")) {
		return [
			{
				$type: "typingEvent",
				did: asDid(frame.did),
				channel: asSpace(frame.channel),
			},
		];
	}

	if (frameIs(frame, "presenceEvent")) {
		return [
			{
				$type: "presenceEvent",
				did: asDid(frame.did),
				presence: frame.presence as Presence,
			},
		];
	}

	if (frameIs(frame, "voiceEvent")) return voiceEvents(frame);

	if (frameIs(frame, "notificationEvent")) {
		return [
			{
				$type: "notificationEvent",
				notification: frame.notification as NotificationView,
			},
		];
	}

	if (frameIs(frame, "seenEvent")) {
		if (!frame.seenAt) return [];

		return [
			{
				$type: "seenEvent",
				...(frame.channel ? { channel: asSpace(frame.channel) } : {}),
				...(frame.message
					? {
							message: {
								did: asDid(frame.message.did),
								rkey: frame.message.rkey,
							},
						}
					: {}),
				unread: frame.unread,
				seenAt: frame.seenAt as Datetime,
				...(frame.clearedAt ? { clearedAt: frame.clearedAt as Datetime } : {}),
			},
		];
	}

	if (frameIs(frame, "readCursorEvent")) {
		if (frame.cursors.length === 0) return [];

		return [
			{
				$type: "readCursorEvent",
				community: asDid(frame.community),
				cursors: frame.cursors.map(({ channel, cursor }) => ({
					channel,
					cursor,
				})),
			},
		];
	}

	if (frameIs(frame, "preferencesEvent")) {
		const { communityOrder, gifFavorites, mutes } = frame.preferences;

		if (!communityOrder || !gifFavorites || !mutes) return [];

		return [
			{ $type: "preferencesEvent", preferences: fromWire(frame.preferences) },
		];
	}

	if (frameIs(frame, "threadEvent")) {
		const event = known(
			frame.event === "activity" ? "update" : frame.event,
			CHANGE,
		);

		if (event === "delete" && !frame.thread) {
			if (!frame.space) return [];

			return [
				{
					$type: "threadRemovedEvent",
					space: asSpace(frame.space),
					...(frame.channel ? { channel: asSpace(frame.channel) } : {}),
				},
			];
		}

		if (!frame.thread || !event) return [];

		return [
			{
				$type: "threadEvent",
				event,
				thread: frame.thread as ThreadView,
			},
		];
	}

	return undefined;
};
