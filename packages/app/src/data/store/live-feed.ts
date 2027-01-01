import {
	classifyThrown,
	createLogger,
	isFutureDated,
} from "@colibri-social/lib";
import {
	type LiveEvent,
	type MessageView,
	type NotificationView,
	type ProfileView,
	placementOf,
	type SpaceRef,
} from "@colibri-social/sdk";
import { onCleanup, untrack } from "solid-js";
import { summarizeMessage } from "../channel-summary";
import type { createNotificationStore } from "../notifications";
import type { StoreCore } from "./core";
import { communityOfRef, messageKey } from "./helpers";
import type { ModeratedPreviews } from "./moderated-previews";
import type { OwnReactions } from "./own-reactions";
import { reactionKeyOf } from "./own-reactions";
import { type PresenceState, withVoice } from "./presence";
import type { Summaries } from "./summaries";
import type { Threads } from "./threads";
import type { UnreadStore } from "./unread";
import type { Writes } from "./writes";

const NOTIFIED_REFETCH_DELAY_MS = 1_000;
const NOTIFIED_REFETCH_LIMIT = 5;

const log = createLogger("store");

type MessageEvent = Extract<LiveEvent, { $type: "messageEvent" }>;
type HistoryEvent = Extract<LiveEvent, { $type: "historyEvent" }>;

type LiveFeedDeps = {
	summaries: Summaries;
	writes: Writes;
	ownReactions: OwnReactions;
	unread: UnreadStore;
	threads: Threads;
	previews: ModeratedPreviews;
	presence: PresenceState;
	notifications: ReturnType<typeof createNotificationStore>;
	applyViewer: (next: ProfileView) => void;
};

export const watchLiveFeed = (core: StoreCore, deps: LiveFeedDeps) => {
	const { source, viewer, channels, currentEpoch } = core;
	const { summaries, writes, presence, notifications } = deps;
	const { tails, summaryAnchors, lastMessages } = summaries;
	const { messageListeners } = writes;

	const tailStart = (ref: SpaceRef, message: MessageView) => {
		const anchor = summaryAnchors.get(ref);

		summaryAnchors.delete(ref);

		const epoch = currentEpoch();

		if (!anchor || epoch === undefined || anchor.epoch !== epoch) {
			return undefined;
		}

		return placementOf(message) > anchor.rkey
			? { epoch, after: anchor.rkey }
			: undefined;
	};

	const feedTail = (event: MessageEvent) => {
		const ref = event.channel;

		if (event.event === "delete") {
			const rkey = event.rkey ?? event.message?.rkey;

			if (rkey) tails.remove(ref, rkey);

			return;
		}

		const message = event.message;

		if (!message) return;

		if (event.event === "update") {
			tails.update(ref, message);

			return;
		}

		tails.append(
			ref,
			message,
			tails.has(ref) ? undefined : tailStart(ref, message),
		);
	};

	const deliver = (ref: SpaceRef, event: MessageEvent) => {
		if (!messageListeners.get(ref)?.(event)) feedTail(event);
	};

	const notifiedCopies = new Map<string, ReturnType<typeof setTimeout>>();

	onCleanup(() => {
		for (const timer of notifiedCopies.values()) clearTimeout(timer);

		notifiedCopies.clear();
	});

	const refetchNotified = (ref: SpaceRef, rkey: string) => {
		const key = messageKey(ref, rkey);

		clearTimeout(notifiedCopies.get(key));

		const timer = setTimeout(() => {
			if (notifiedCopies.get(key) !== timer) return;

			void source
				.listMessages({
					channel: ref,
					around: rkey,
					limit: NOTIFIED_REFETCH_LIMIT,
				})
				.then(
					(page) => {
						const message = page.items.find((entry) => entry.rkey === rkey);

						if (!message || notifiedCopies.get(key) !== timer) return;

						deliver(ref, {
							$type: "messageEvent",
							event: "update",
							channel: ref,
							message,
						});
					},
					(thrown: unknown) => {
						log.warn("notified message refetch failed", {
							code: classifyThrown(thrown, {
								method: "channel.listMessages",
							}).code,
						});
					},
				)
				.finally(() => {
					if (notifiedCopies.get(key) === timer) notifiedCopies.delete(key);
				});
		}, NOTIFIED_REFETCH_DELAY_MS);

		notifiedCopies.set(key, timer);
	};

	const feedNotifiedMessage = (view: NotificationView) => {
		const message = view.message;

		if (!message) return;

		const ref = (view.thread ?? view.channel) as SpaceRef;

		const known = (list: readonly MessageView[] | undefined) => {
			return !!list?.some((entry) => entry.rkey === message.rkey);
		};

		if (known(untrack(() => channels.get(ref)?.messages()))) return;
		if (known(tails.peek(ref)?.messages)) return;

		deliver(ref, {
			$type: "messageEvent",
			event: "create",
			channel: ref,
			message,
		});

		refetchNotified(ref, message.rkey);
	};

	const forgetNotified = (ref: SpaceRef, rkey: string | undefined) => {
		if (!rkey) return;

		const key = messageKey(ref, rkey);

		clearTimeout(notifiedCopies.get(key));
		notifiedCopies.delete(key);
	};

	const onMessage = (event: MessageEvent) => {
		forgetNotified(event.channel, event.message?.rkey ?? event.rkey);

		if (event.event === "create" && event.message) {
			summaries.movedBack(event.channel, event.message.rkey);

			if (notifications.unmarkMoved(event.channel, [event.message.rkey])) {
				void notifications.refresh();
			}
		}

		if (event.event === "create" && event.message && !event.imported) {
			deps.unread.markUnread(event.message);
			writes.typingStops.get(event.channel)?.(event.message.author.did);
			summaries.putSummary(summarizeMessage(event.message, event.channel));
		}

		if (event.event === "update" && event.message) {
			const current = lastMessages[event.channel];

			if (
				current?.rkey === event.message.rkey &&
				!isFutureDated(event.message)
			) {
				summaries.summaries.put(
					event.channel,
					summarizeMessage(event.message, event.channel),
				);
			}
		}

		if (event.event === "delete") {
			const rkey = event.rkey ?? event.message?.rkey;
			const current = lastMessages[event.channel];

			if (current && current.rkey === rkey) {
				void summaries.loadSummaries(
					communityOfRef(event.channel),
					event.channel,
				);
			}

			if (rkey) notifications.dropMessage(event.channel, rkey);
		}

		deliver(event.channel, event);
	};

	const onHistory = ({ channel, oldest, newest }: HistoryEvent) => {
		const known = core.historyRanges.get(channel);

		core.historyRanges.set(channel, {
			oldest: known && known.oldest < oldest ? known.oldest : oldest,
			newest: known && known.newest > newest ? known.newest : newest,
		});

		core.feedControls.get(channel)?.historyChanged();
	};

	source.subscribe((event) => {
		switch (event.$type) {
			case "messageEvent":
				onMessage(event);

				return;
			case "historyEvent":
				onHistory(event);

				return;
			case "messagesMovedEvent": {
				summaries.movedOut(event.space, event.rkeys);
				notifications.markMoved(event.space, event.rkeys);
				void notifications.refresh();

				for (const rkey of event.rkeys) {
					forgetNotified(event.space, rkey);

					deliver(event.space, {
						$type: "messageEvent",
						event: "delete",
						channel: event.space,
						rkey,
					});
				}

				return;
			}
			case "messageLabelEvent":
				messageListeners.get(event.space)?.(event);
				deps.previews.onLabel(event);

				return;
			case "reactionEvent":
				if (
					event.actor === viewer.did &&
					deps.ownReactions.isOwnReaction(
						reactionKeyOf(event.channel, event.target.rkey, event.emoji),
					)
				) {
					return;
				}

				if (!messageListeners.get(event.channel)?.(event)) {
					tails.react(event.channel, {
						rkey: event.target.rkey,
						author: event.target.did,
						emoji: event.emoji,
						customEmoji: event.customEmoji,
						actor: event.actor,
						add: event.event === "create",
						viewer: viewer.did,
					});
				}

				return;
			case "typingEvent":
				writes.typingListeners.get(event.channel)?.(event.did);

				return;
			case "presenceEvent": {
				presence.seededPresence.delete(event.did);

				const current = untrack(() => presence.presence[event.did]);
				const next = withVoice(event.presence, current?.voice);

				presence.presences.put(event.did, next);

				if (!next.voice) presence.setSpeaking(event.did, false);

				return;
			}
			case "voiceActivityEvent":
				presence.setSpeaking(event.did, event.speaking);

				return;
			case "voiceStateEvent":
				presence.applyVoiceState(event.did, event.channel, event.voice);

				return;
			case "viewerEvent":
				deps.applyViewer(event.profile);

				return;
			case "seenEvent":
				if (event.channel) {
					deps.threads.markThreadSeen(event.channel, {
						keepMentions: true,
					});
				}

				return;
			case "notificationEvent":
				feedNotifiedMessage(event.notification);

				return;
		}
	});
};
