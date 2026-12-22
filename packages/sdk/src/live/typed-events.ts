import type { LiveEvent } from "../events.js";
import type {
	BridgedReactor,
	Did,
	MemberView,
	MessageView,
	ReactionEmojiRef,
	SpaceRef,
} from "../types.js";

export type MessageEvent = {
	channel: SpaceRef;
	message: MessageView;
};

export type MessageDeleteEvent = {
	channel: SpaceRef;
	rkey: string;
};

export type ReactionEvent = {
	channel: SpaceRef;
	target: { did: Did; rkey: string };
	emoji: string;
	customEmoji?: ReactionEmojiRef;
	actor: Did;
	bridged?: BridgedReactor;
};

export type MemberEvent = {
	community: Did;
	member: MemberView;
};

export type MemberLeaveEvent = {
	community: Did;
	subject: Did;
};

export type LiveEvents = {
	message: MessageEvent;
	messageUpdate: MessageEvent;
	messageDelete: MessageDeleteEvent;
	reactionAdd: ReactionEvent;
	reactionRemove: ReactionEvent;
	memberJoin: MemberEvent;
	memberUpdate: MemberEvent;
	memberLeave: MemberLeaveEvent;
};

type Typed = {
	[K in keyof LiveEvents]: { name: K; payload: LiveEvents[K] };
}[keyof LiveEvents];

const messageEvent = (
	event: Extract<LiveEvent, { $type: "messageEvent" }>,
): Typed | undefined => {
	const { channel, message, rkey } = event;

	if (event.event === "delete") {
		return rkey
			? { name: "messageDelete", payload: { channel, rkey } }
			: undefined;
	}

	if (!message) return undefined;

	return event.event === "create"
		? { name: "message", payload: { channel, message } }
		: { name: "messageUpdate", payload: { channel, message } };
};

export const typedEvent = (event: LiveEvent): Typed | undefined => {
	switch (event.$type) {
		case "messageEvent":
			return event.imported ? undefined : messageEvent(event);
		case "reactionEvent": {
			const { $type: _, event: kind, ...payload } = event;

			return kind === "create"
				? { name: "reactionAdd", payload }
				: { name: "reactionRemove", payload };
		}
		case "memberJoinEvent":
			return {
				name: "memberJoin",
				payload: { community: event.community, member: event.member },
			};
		case "memberUpdateEvent":
			return {
				name: "memberUpdate",
				payload: { community: event.community, member: event.member },
			};
		case "memberLeaveEvent":
			return {
				name: "memberLeave",
				payload: { community: event.community, subject: event.subject },
			};
		default:
			return undefined;
	}
};
