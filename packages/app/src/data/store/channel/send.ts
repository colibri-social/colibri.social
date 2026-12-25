import { isFutureDated, nextTid } from "@colibri-social/lib";
import type { Facet, MessageView } from "@colibri-social/sdk";
import { untrack } from "solid-js";
import {
	isWithheldFrom,
	summarizeMessage,
	summarizePending,
} from "../../channel-summary";
import { messageKey, outboxNonce, outboxSeq } from "../helpers";
import type { PendingMessage, SendInput } from "../types";
import type { ChannelDeps } from "./deps";
import type { FeedPending } from "./pending";
import type { FeedState } from "./state";

export const createFeedSend = (
	state: FeedState,
	deps: ChannelDeps,
	pending: FeedPending,
) => {
	const { ref, community, messages, setPending } = state;
	const { writes, summaries } = deps;
	const { outbox } = writes;
	const { upsert, replaceSummary, patchPending, dropPending } = pending;

	const viewerDid = () => {
		return deps.core.viewer.did;
	};

	const send = async (input: SendInput) => {
		const rkey = nextTid();

		const parentAuthor = input.parent
			? untrack(messages).find((message) => message.rkey === input.parent)
					?.author.did
			: undefined;

		const files = input.files ?? [];

		const issued = outbox.enqueue({
			t: "send",
			channel: ref,
			rkey,
			text: input.text,
			...(input.facets ? { facets: input.facets } : {}),
			...(input.parent ? { parent: input.parent } : {}),
			...(parentAuthor ? { parentAuthor } : {}),
			...(input.attachments?.length ? { attachments: input.attachments } : {}),
			...(input.suppressedEmbeds?.length
				? { suppressedEmbeds: input.suppressedEmbeds }
				: {}),
			files: files.map((file) => ({
				file: file.file,
				...(file.spoiler ? { spoiler: true } : {}),
				...(file.alt ? { alt: file.alt } : {}),
			})),
		});

		const entry: PendingMessage = {
			nonce: outboxNonce(issued.seq),
			rkey,
			channel: ref,
			text: input.text,
			facets: input.facets,
			parent: input.parent,
			attachments: input.attachments,
			...(input.suppressedEmbeds?.length
				? { suppressedEmbeds: input.suppressedEmbeds }
				: {}),
			uploads: files.length
				? files.map((file, index) => ({
						id: `${index}`,
						file: file.file,
						previewSrc: file.previewSrc,
						...(file.spoiler ? { spoiler: true } : {}),
						...(file.alt ? { alt: file.alt } : {}),
						progress: 0,
					}))
				: undefined,
			createdAt: new Date().toISOString(),
			state: "pending",
		};

		writes.sentNonces.set(rkey, entry.nonce);
		setPending((list) => [...list, entry]);
		summaries.putSummary(summarizePending(entry, viewerDid()), true);
		await issued.settled.catch(() => undefined);
	};

	const retry = async (nonce: string) => {
		const seq = outboxSeq(nonce);

		if (seq === undefined) return;

		patchPending(nonce, (item) => ({
			...item,
			state: "pending",
			uploads: item.uploads?.map((upload) => ({
				...upload,
				failed: false,
			})),
		}));

		outbox.retry(seq);
	};

	const discard = (nonce: string) => {
		const discarded = untrack(state.pending).find(
			(entry) => entry.nonce === nonce,
		);

		const seq = outboxSeq(nonce);

		if (discarded) state.discardedSends.set(discarded.rkey, "waiting");
		if (seq !== undefined) outbox.discard(seq);

		dropPending(nonce);

		if (discarded && summaries.lastMessages[ref]?.rkey === discarded.rkey) {
			void summaries.loadSummaries(community, ref);
		}
	};

	const edit = async (
		rkey: string,
		text: string,
		facets?: Facet[],
		suppressedEmbeds?: string[],
	) => {
		const previous = untrack(messages).find((message) => message.rkey === rkey);
		const queued = untrack(state.pending).find((entry) => entry.rkey === rkey);
		const suppression = suppressedEmbeds ? { suppressedEmbeds } : {};

		if (queued) {
			patchPending(queued.nonce, (entry) => ({
				...entry,
				text,
				facets,
				...suppression,
			}));

			replaceSummary(
				rkey,
				summarizePending({ ...queued, text, facets }, viewerDid()),
			);
		}

		if (previous) {
			const next: MessageView = {
				...previous,
				text,
				updatedAt: new Date().toISOString() as MessageView["updatedAt"],
			};

			if (facets?.length) next.facets = facets;
			else delete next.facets;

			if (suppressedEmbeds?.length) {
				next.suppressedEmbeds =
					suppressedEmbeds as MessageView["suppressedEmbeds"];
			} else if (suppressedEmbeds) {
				delete next.suppressedEmbeds;
			}

			upsert(next);
			replaceSummary(rkey, summarizeMessage(next));
		}

		const issued = outbox.enqueue({
			t: "edit",
			channel: ref,
			rkey,
			text,
			...(facets?.length ? { facets } : {}),
			...suppression,
		});

		void issued.settled.then(
			(result) => {
				if (result.message && !queued) {
					upsert(result.message);
					replaceSummary(rkey, summarizeMessage(result.message));
				}
			},
			(thrown: unknown) => {
				if (previous) {
					upsert(previous);
					replaceSummary(rkey, summarizeMessage(previous));
				}

				writes.reportWriteFailure("edit", thrown);
			},
		);
	};

	const remove = async (rkey: string) => {
		const previous = untrack(messages).find((message) => message.rkey === rkey);

		const drop = (list: readonly MessageView[]) => {
			return list.filter((entry) => entry.rkey !== rkey);
		};

		state.setMessages(drop);
		state.editLatest(drop);

		const wasLatest = summaries.lastMessages[ref]?.rkey === rkey;

		if (wasLatest) {
			const fallback = (
				untrack(state.gap)?.latest ?? untrack(messages)
			).findLast(
				(message) =>
					!isFutureDated(message) && !isWithheldFrom(message, viewerDid()),
			);

			if (fallback) summaries.summaries.put(ref, summarizeMessage(fallback));
			else summaries.summaries.remove(ref);
		}

		summaries.deletedMessages.add(messageKey(ref, rkey));

		const issued = outbox.enqueue({ t: "delete", channel: ref, rkey });

		void issued.settled.then(
			() => {
				if (wasLatest) void summaries.loadSummaries(community, ref);
			},
			(thrown: unknown) => {
				summaries.deletedMessages.delete(messageKey(ref, rkey));

				if (previous) upsert(previous);

				if (wasLatest && previous) {
					summaries.putSummary(summarizeMessage(previous));
				} else if (wasLatest) void summaries.loadSummaries(community, ref);

				writes.reportWriteFailure("delete", thrown);
			},
		);
	};

	return { send, retry, discard, edit, remove };
};
