import { frameIs, type ServerFrame } from "@colibri-social/lib";
import {
	catalogFromWire,
	libraryFromWire,
	type WireLibrary,
} from "../../emoji/wire.js";
import type { LiveEvent } from "../../events.js";
import type {
	CategoryView,
	ChannelView,
	CommunityView,
	MemberView,
	ModerationView,
	RoleView,
} from "../../types.js";
import {
	asDid,
	asSpace,
	CHANGE,
	type FrameContext,
	known,
	layoutInvalidated,
} from "./shared.js";

export const spaceFrameEvents = (
	frame: ServerFrame,
	context: FrameContext,
): LiveEvent[] | undefined => {
	if (frameIs(frame, "channelEvent")) {
		const event = known(frame.event, CHANGE);

		if (event === "delete" && !frame.channel) {
			if (!frame.space) return [];

			return [
				{
					$type: "channelRemovedEvent",
					community: asDid(frame.community),
					channel: asSpace(frame.space),
				},
			];
		}

		if (!event) return [];
		if (!frame.channel) return [layoutInvalidated(frame.community)];

		return [
			{
				$type: "channelEvent",
				event,
				community: asDid(frame.community),
				channel: frame.channel as ChannelView,
			},
		];
	}

	if (frameIs(frame, "categoryEvent")) {
		const event = known(frame.event, CHANGE);

		if (event === "delete" && !frame.category) {
			if (!frame.rkey) return [];

			return [
				{
					$type: "categoryRemovedEvent",
					community: asDid(frame.community),
					rkey: frame.rkey,
				},
			];
		}

		if (!event) return [];
		if (!frame.category) return [layoutInvalidated(frame.community)];

		return [
			{
				$type: "categoryEvent",
				event,
				community: asDid(frame.community),
				category: frame.category as CategoryView,
			},
		];
	}

	if (frameIs(frame, "roleEvent")) {
		const event = known(frame.event, CHANGE);

		if (event === "delete" && !frame.role) {
			if (!frame.rkey) return [];

			return [
				{
					$type: "roleRemovedEvent",
					community: asDid(frame.community),
					rkey: frame.rkey,
				},
				layoutInvalidated(frame.community),
			];
		}

		if (!event) return [];

		if (!frame.role) {
			return [
				{ $type: "rolesInvalidatedEvent", community: asDid(frame.community) },
				layoutInvalidated(frame.community),
			];
		}

		return [
			{
				$type: "roleEvent",
				event,
				community: asDid(frame.community),
				role: frame.role as RoleView,
			},
		];
	}

	if (frameIs(frame, "communityEvent")) {
		const event = known(frame.event, ["create", "update", "delete"] as const);

		if (event === "delete" && !frame.view) {
			return [
				{ $type: "communityRemovedEvent", community: asDid(frame.community) },
			];
		}

		if (!event) return [];
		if (event === "create" && !frame.view) return [];

		if (!frame.view) {
			return [
				{
					$type: "communityInvalidatedEvent",
					community: asDid(frame.community),
				},
				layoutInvalidated(frame.community),
			];
		}

		return [
			{
				$type: "communityEvent",
				event,
				community: frame.view as CommunityView,
			},
		];
	}

	if (frameIs(frame, "memberEvent")) {
		const member = frame.member;

		if (frame.event === "join") {
			if (!member) return [];

			return [
				{
					$type: "memberJoinEvent",
					community: asDid(frame.community),
					member: member as MemberView,
				},
			];
		}

		if (frame.event === "leave") {
			const subject = frame.subject ?? member?.actor.did;

			if (!subject) return [];

			return [
				{
					$type: "memberLeaveEvent",
					community: asDid(frame.community),
					subject: asDid(subject),
				},
			];
		}

		if (frame.event !== "update" || !member) return [];

		return [
			{
				$type: "memberUpdateEvent",
				community: asDid(frame.community),
				member: member as MemberView,
			},
		];
	}

	if (frameIs(frame, "moderationEvent")) {
		return [
			{
				$type: "moderationEvent",
				community: asDid(frame.community),
				entry: frame.entry as ModerationView,
			},
		];
	}

	if (frameIs(frame, "applicationEvent")) {
		return [
			{
				$type: "accessEvent",
				community: asDid(frame.community),
				kind: "applications",
			},
		];
	}

	if (frameIs(frame, "bridgeUpdateEvent")) {
		const event = known(frame.event, ["rooms", "backfill"] as const);

		if (!event) return [];

		return [
			{
				$type: "bridgeUpdateEvent",
				event,
				community: asDid(frame.community),
				registration: frame.registration,
				...(frame.channel ? { channel: asSpace(frame.channel) } : {}),
			},
		];
	}

	if (frameIs(frame, "emojiEvent")) {
		if (!context.emojiBlobUrl) return [];

		return [
			{
				$type: "emojiEvent",
				catalog: catalogFromWire(frame.catalog, context.emojiBlobUrl),
			},
		];
	}

	if (frameIs(frame, "emojiLibraryEvent")) {
		if (!context.emojiBlobUrl) return [];

		return [
			{
				$type: "emojiLibraryEvent",
				library: libraryFromWire(
					frame.library as WireLibrary,
					context.emojiBlobUrl,
				),
			},
		];
	}

	if (frameIs(frame, "communityProgressEvent")) {
		return [
			{
				$type: "communityProgressEvent",
				step: frame.step,
				completed: frame.completed,
				total: frame.total,
				...(frame.community ? { community: asDid(frame.community) } : {}),
				...(frame.message ? { message: frame.message } : {}),
			},
		];
	}

	if (frameIs(frame, "invitationEvent")) {
		return [
			{
				$type: "accessEvent",
				community: asDid(frame.community),
				kind: "invitations",
			},
		];
	}

	return undefined;
};
