import type { LiveConnection } from "../live/live-connection.js";
import { HIDDEN_LABEL } from "../types.js";
import type { ChannelViews } from "./channel-views.js";
import type { Emitter } from "./emitter.js";
import type { ClientEvents } from "./events.js";
import type { Channel, Space } from "./space.js";

type EventQueue = (channel: string | undefined, emit: () => void) => void;

export type SpaceEventsOptions = {
	did: string;
	live: LiveConnection;
	views: ChannelViews;
	emitter: Emitter<ClientEvents>;
	space: (did: string) => Space;
	channel: (ref: string) => Channel;
	queue: EventQueue;
	ignored: (did: string) => boolean;
};

const CHANNEL_EVENTS = {
	create: "channelCreate",
	update: "channelUpdate",
} as const;

const MODERATION_EVENTS = {
	ban: "memberBan",
	kick: "memberKick",
	unban: "memberUnban",
} as const;

const isModerationAction = (
	action: string,
): action is keyof typeof MODERATION_EVENTS => {
	return Object.hasOwn(MODERATION_EVENTS, action);
};

export const watchSpaceEvents = (options: SpaceEventsOptions) => {
	const { did, views, emitter, channel, queue } = options;

	const deleted = (ref: string) => {
		queue(undefined, () => {
			emitter.emit("channelDelete", channel(ref));
			views.remove(ref);
		});
	};

	return options.live.subscribe((event) => {
		switch (event.$type) {
			case "channelEvent": {
				const { space } = event.channel;
				const kind = event.event;

				views.put(event.channel);

				if (kind === "delete") {
					deleted(space);

					return;
				}

				queue(undefined, () => {
					emitter.emit(CHANNEL_EVENTS[kind], channel(space));
				});

				return;
			}
			case "channelRemovedEvent":
				deleted(event.channel);

				return;
			case "messageLabelEvent": {
				if (event.val !== HIDDEN_LABEL || options.ignored(event.src)) return;

				const { subject } = event;

				queue(event.space, () => {
					emitter.emit("messageHidden", {
						message: channel(event.space).message(subject.rkey, subject.did),
						hidden: event.event === "create",
						by: event.src,
					});
				});

				return;
			}
			case "moderationEvent": {
				const { entry } = event;
				const { action } = entry;

				if (!isModerationAction(action) || options.ignored(entry.createdBy)) {
					return;
				}

				queue(undefined, () => {
					const space = options.space(event.community);

					emitter.emit(MODERATION_EVENTS[action], {
						space,
						member: space.member(entry.subject.did),
						profile: entry.subject,
						reason: entry.reason,
						by: entry.createdBy,
						createdAt: entry.createdAt,
					});
				});

				return;
			}
			case "memberRolesEvent":
				if (event.subject === did) views.refresh(event.community);

				return;
			case "memberUpdateEvent":
				if (event.member.actor.did === did) views.refresh(event.community);

				return;
			case "memberLeaveEvent":
				if (event.subject === did) views.forget(event.community);

				return;
			case "roleEvent":
			case "roleRemovedEvent":
			case "rolesInvalidatedEvent":
			case "categoryEvent":
			case "categoryRemovedEvent":
			case "layoutInvalidatedEvent":
				views.refresh(event.community);

				return;
			case "communityRemovedEvent":
				views.forget(event.community);

				return;
			default:
				return;
		}
	});
};
