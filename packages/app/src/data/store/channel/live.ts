import {
	type BridgedReactor,
	type Datetime,
	type Did,
	MESSAGE_COLLECTION,
	type MessageView,
	type ReactionEmojiRef,
} from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import { reactIn } from "../../live-tail";
import { arrivedWhileAway } from "../../visibility";
import { outboxNonce } from "../helpers";
import type { ChannelDeps } from "./deps";
import { type MessageLabels, withParentLabels } from "./parent-labels";
import type { FeedPending } from "./pending";
import type { FeedRead } from "./read";
import type { FeedState } from "./state";

const TYPING_MS = 6000;

export const createFeedLive = (
	state: FeedState,
	deps: ChannelDeps,
	pending: FeedPending,
	read: FeedRead,
) => {
	const { ref, ready, typingTimers, setTypingSet } = state;
	const { core, writes } = deps;
	const { upsert } = pending;

	const applyReaction = (
		target: { did?: Did; rkey: string },
		emoji: string,
		actor: Did,
		add: boolean,
		customEmoji?: ReactionEmojiRef,
		bridged?: BridgedReactor,
	) => {
		const react = (list: readonly MessageView[]) => {
			return reactIn(list, {
				rkey: target.rkey,
				...(target.did ? { author: target.did } : {}),
				emoji,
				customEmoji,
				actor,
				...(bridged ? { bridged } : {}),
				add,
				viewer: core.viewer.did,
			});
		};

		state.setMessages(react);
		state.editLatest(react);
	};

	const listenOutbox = () => {
		writes.outboxListeners.set(ref, (event) => {
			if (
				event.entry.op.t === "forward" &&
				event.type === "sent" &&
				event.message &&
				untrack(ready)
			) {
				upsert(event.message);

				return;
			}

			if (event.entry.op.t !== "send") return;

			const nonce = outboxNonce(event.entry.seq);

			if (event.type === "rekeyed") {
				pending.rekeyPending(nonce, event.from, event.entry.op.rkey);

				return;
			}

			if (event.type === "landedAfterDiscard") {
				const landed = event.message?.rkey ?? event.entry.op.rkey;

				if (!state.discardedSends.has(landed)) {
					state.discardedSends.set(landed, "waiting");
				}

				pending.retract(landed);

				return;
			}

			if (event.type === "progress") {
				pending.patchUpload(
					nonce,
					`${event.file}`,
					event.failed
						? { failed: true }
						: { progress: event.fraction, failed: false },
				);

				return;
			}

			if (event.type === "sent") {
				if (event.message) {
					pending.settlePending(nonce, event.message);

					return;
				}

				const drop = () => {
					return pending.dropPending(nonce);
				};

				const refreshing = core.feedControls.get(ref)?.refresh();

				if (refreshing) void refreshing.then(drop, drop);
				else drop();

				return;
			}

			if (event.type === "failed") {
				pending.patchPending(nonce, (item) => ({
					...item,
					state: "failed",
					failure: event.code,
				}));

				if (event.code === "ServerFileTooLarge") {
					writes.notifyWriteFailure({ kind: "send", code: event.code });
				}

				return;
			}

			pending.dropPending(nonce);
		});

		void writes.outbox.ready().then(pending.adoptQueued);
	};

	const listenMessages = () => {
		writes.messageListeners.set(ref, (event) => {
			if (
				event.$type === "messageEvent" &&
				event.event !== "delete" &&
				event.message &&
				pending.settleEcho(event.message)
			) {
				return true;
			}

			if (event.$type === "rateLimitedEvent") {
				if (event.collection === MESSAGE_COLLECTION) {
					pending.refuseSent(event.rkey);
				}

				return true;
			}

			if (!untrack(ready)) return false;

			if (event.$type === "messageEvent") {
				if (event.event === "delete" && event.rkey) {
					const rkey = event.rkey;

					const drop = (list: readonly MessageView[]) => {
						return list.filter((entry) => entry.rkey !== rkey);
					};

					state.setMessages(drop);
					state.editLatest(drop);

					return true;
				}

				if (event.message && pending.beforeWindow(event.message)) return true;

				const { message, imported } = event;

				if (message) {
					batch(() => {
						upsert(message, imported);

						if (event.event === "create" && !imported) {
							read.markMissed([message], arrivedWhileAway);
						}
					});
				}

				return true;
			}

			if (event.$type === "messageLabelEvent") {
				const relabel = (labels: MessageLabels): MessageLabels => {
					const others = labels.filter((label) => label.val !== event.val);

					if (event.event !== "create") return others;

					return [
						...others,
						{
							src: event.src,
							val: event.val,
							createdAt: new Date().toISOString() as Datetime,
						},
					];
				};

				const relabelParents = (list: readonly MessageView[]) => {
					return withParentLabels(list, event.subject, relabel);
				};

				state.setMessages(relabelParents);
				state.editLatest(relabelParents);

				const current = untrack(state.messages).find(
					(entry) =>
						entry.rkey === event.subject.rkey &&
						entry.author.did === event.subject.did,
				);

				if (!current) return true;

				upsert({ ...current, labels: relabel(current.labels) });

				return true;
			}

			if (event.$type === "reactionEvent") {
				applyReaction(
					event.target,
					event.emoji,
					event.actor,
					event.event === "create",
					event.customEmoji,
					event.bridged,
				);
			}

			return true;
		});
	};

	const listenTyping = () => {
		writes.typingListeners.set(ref, (did) => {
			if (did === core.viewer.did) return;

			const timer = typingTimers.get(did);

			if (timer) clearTimeout(timer);

			setTypingSet((list) => (list.includes(did) ? list : [...list, did]));

			typingTimers.set(
				did,
				setTimeout(() => {
					typingTimers.delete(did);
					setTypingSet((list) => list.filter((entry) => entry !== did));
				}, TYPING_MS),
			);
		});
	};

	const stopTyping = (did: Did) => {
		const timer = typingTimers.get(did);

		if (timer) clearTimeout(timer);

		typingTimers.delete(did);
		setTypingSet((list) => list.filter((entry) => entry !== did));
	};

	return {
		applyReaction,
		listenOutbox,
		listenMessages,
		listenTyping,
		stopTyping,
	};
};
