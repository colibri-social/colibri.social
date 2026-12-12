import { nextTid } from "@colibri-social/lib";
import {
	type Did,
	type MessageView,
	placementOf,
	type ReactionEmojiRef,
} from "@colibri-social/sdk";
import { untrack } from "solid-js";
import { insertSorted } from "../feed-order";
import { reactionKeyOf } from "../own-reactions";
import type { CreateThreadDraft } from "../types";
import type { ChannelDeps } from "./deps";
import type { FeedPending } from "./pending";
import type { FeedState } from "./state";

export const createMessageTools = (
	state: FeedState,
	deps: ChannelDeps,
	pending: FeedPending,
	applyReaction: (
		target: { did?: Did; rkey: string },
		emoji: string,
		actor: Did,
		add: boolean,
		customEmoji?: ReactionEmojiRef,
	) => void,
) => {
	const { ref, messages, ready } = state;
	const { core, writes, ownReactions } = deps;
	const { source } = core;
	const { upsert } = pending;

	const react = async (
		rkey: string,
		emoji: string,
		add: boolean,
		customEmoji?: ReactionEmojiRef,
	) => {
		const author = untrack(messages).find((message) => message.rkey === rkey)
			?.author.did;

		if (!author) return;

		applyReaction(
			{ did: author, rkey },
			emoji,
			core.viewer.did,
			add,
			customEmoji,
		);

		const key = reactionKeyOf(ref, rkey, emoji);
		const previous = ownReactions.reactionKeys.get(key);
		const reaction = add ? nextTid() : previous;

		if (add && reaction) ownReactions.reactionKeys.set(key, reaction);
		else ownReactions.reactionKeys.delete(key);

		ownReactions.beginOwnReaction(key);

		const issued = writes.outbox.enqueue({
			t: "react",
			channel: ref,
			rkey,
			emoji,
			...(add && customEmoji ? { customEmoji } : {}),
			add,
			author,
			...(reaction ? { reaction } : {}),
		});

		issued.settled.then(
			() => ownReactions.endOwnReaction(key),
			(thrown: unknown) => {
				ownReactions.endOwnReaction(key);

				applyReaction(
					{ did: author, rkey },
					emoji,
					core.viewer.did,
					!add,
					customEmoji,
				);

				if (
					ownReactions.reactionKeys.get(key) === (add ? reaction : undefined)
				) {
					if (previous) ownReactions.reactionKeys.set(key, previous);
					else ownReactions.reactionKeys.delete(key);
				}

				writes.reportWriteFailure("react", thrown);
			},
		);
	};

	const detach = (rkeys: readonly string[]) => {
		const keys = new Set(rkeys);

		const keep = (list: readonly MessageView[]) => {
			return list.filter((entry) => !keys.has(entry.rkey));
		};

		const removed = [
			...messages(),
			...(untrack(state.gap)?.latest ?? []),
		].filter((entry) => keys.has(entry.rkey));

		if (removed.length > 0) {
			state.setMessages(keep);
			state.editLatest(keep);
		}

		return removed;
	};

	const attach = (incoming: readonly MessageView[]) => {
		if (!ready() || incoming.length === 0) return;

		const keys = new Set(incoming.map((entry) => entry.rkey));
		const after = untrack(state.gap)?.after;

		const newer = after
			? incoming.filter((entry) => placementOf(entry) > after)
			: [];

		const older = after
			? incoming.filter((entry) => placementOf(entry) <= after)
			: incoming;

		const merge = (add: readonly MessageView[]) => {
			return (list: readonly MessageView[]) =>
				insertSorted(
					list.filter((entry) => !keys.has(entry.rkey)),
					add,
				);
		};

		state.setMessages(merge(older));

		if (newer.length > 0) state.editLatest(merge(newer));
	};

	return {
		react,
		detach,
		attach,
		createThread: async (input: CreateThreadDraft) => {
			const created = await source.createThread({
				community: state.community,
				channel: ref,
				name: input.name,
				anchor: input.anchor,
			});

			deps.threads.upsertThread(created);

			return created;
		},
		setHidden: async (rkey: string, hidden: boolean) => {
			const message = await source.setHidden({
				channel: ref,
				rkey,
				hidden,
			});

			upsert(message);
		},
		setSuppressedEmbeds: async (
			rkey: string,
			uris: string[],
			as: "author" | "moderator",
		) => {
			const input = { channel: ref, rkey, uris };

			const message =
				as === "author"
					? await source.setSuppressedEmbeds(input)
					: await source.setModeratedEmbeds(input);

			upsert(message);
		},
	};
};
