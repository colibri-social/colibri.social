import { isVisibleParent, nextTid, nextTidAfter } from "@colibri-social/lib";
import { type MessageView, placementOf } from "@colibri-social/sdk";
import { batch, untrack } from "solid-js";
import {
	type ChannelSummary,
	summarizeMessage,
	summarizePending,
} from "../../channel-summary";
import { insertSorted, replaceInOrder } from "../feed-order";
import { outboxNonce } from "../helpers";
import type { PendingMessage, PendingUpload } from "../types";
import type { ChannelDeps } from "./deps";
import { withParentLabels } from "./parent-labels";
import type { FeedState } from "./state";

const RATE_LIMITED = "RateLimited";

export const createFeedPending = (
	state: FeedState,
	deps: ChannelDeps,
	remove: (rkey: string) => Promise<void>,
) => {
	const { ref, pending, setPending, discardedSends } = state;
	const { writes, summaries, ownReactions } = deps;

	const viewerDid = () => {
		return deps.core.viewer.did;
	};

	const retract = (rkey: string) => {
		if (discardedSends.get(rkey) !== "waiting") return;

		discardedSends.set(rkey, "retracting");
		void remove(rkey);
	};

	const upsert = (message: MessageView, imported = false) => {
		if (discardedSends.has(message.rkey)) return;

		const place = (list: readonly MessageView[]) => {
			const index = list.findIndex((entry) => entry.rkey === message.rkey);

			if (index === -1) {
				if (!imported && !message.placement) {
					writes.arrivals.arrive(ref, message.rkey);
				}

				return insertSorted(list, [message]);
			}

			return replaceInOrder(
				list,
				index,
				ownReactions.keepOwnReactions(ref, list[index] ?? message, message),
			);
		};

		const relabel = (list: readonly MessageView[]) => {
			return withParentLabels(
				list,
				{ did: message.author.did, rkey: message.rkey },
				() => message.labels,
			);
		};

		const after = untrack(state.gap)?.after;

		if (after && placementOf(message) > after) state.editLatest(place);
		else state.setMessages(place);

		state.setMessages(relabel);
		state.editLatest(relabel);
	};

	const belowNewest = (message: MessageView): MessageView => {
		const list = untrack(state.gap)?.latest ?? untrack(state.messages);
		const floor = list.at(-1)?.placement;

		if (message.placement || !floor || floor < message.rkey) return message;
		if (list.some((entry) => entry.rkey === message.rkey)) return message;

		return { ...message, placement: nextTidAfter(floor) };
	};

	const beforeWindow = (message: MessageView) => {
		const list = untrack(state.messages);
		const oldest = list[0] && placementOf(list[0]);

		return (
			!!untrack(state.cursor) &&
			!!oldest &&
			placementOf(message) < oldest &&
			!list.some((entry) => entry.rkey === message.rkey)
		);
	};

	const replaceSummary = (rkey: string, summary: ChannelSummary) => {
		if (summaries.lastMessages[ref]?.rkey === rkey) {
			summaries.summaries.put(ref, summary);
		}
	};

	const revokePreviews = (entry: PendingMessage) => {
		for (const upload of entry.uploads ?? []) {
			if (upload.previewSrc?.startsWith("blob:")) {
				URL.revokeObjectURL(upload.previewSrc);
			}
		}
	};

	const settlePending = (nonce: string, message: MessageView) => {
		const settled = pending().find((entry) => entry.nonce === nonce);

		if (!message.placement) {
			writes.arrivals.confirm(
				ref,
				message.rkey,
				settled ? Date.parse(settled.createdAt) : undefined,
			);
		}

		batch(() => {
			if (settled) {
				setPending((list) => list.filter((entry) => entry.nonce !== nonce));
			}

			upsert(belowNewest(message));
			replaceSummary(message.rkey, summarizeMessage(message));
		});

		if (settled) revokePreviews(settled);
	};

	const settleEcho = (message: MessageView) => {
		if (discardedSends.has(message.rkey)) {
			retract(message.rkey);

			return true;
		}

		const nonce = writes.sentNonces.get(message.rkey);

		if (!nonce) return false;

		settlePending(nonce, message);

		return true;
	};

	const rekeyPending = (nonce: string, from: string, to: string) => {
		const moved = untrack(pending).find((entry) => entry.nonce === nonce);

		if (writes.sentNonces.get(from) === nonce) writes.sentNonces.delete(from);

		writes.sentNonces.set(to, nonce);

		batch(() => {
			setPending((list) =>
				list.map((entry) => {
					if (entry.nonce === nonce) return { ...entry, rkey: to };
					if (entry.parent === from) return { ...entry, parent: to };

					return entry;
				}),
			);

			if (moved) {
				replaceSummary(
					from,
					summarizePending({ ...moved, rkey: to }, viewerDid()),
				);
			}
		});
	};

	const patchPending = (
		nonce: string,
		change: (entry: PendingMessage) => PendingMessage,
	) => {
		return setPending((list) =>
			list.map((item) => (item.nonce === nonce ? change(item) : item)),
		);
	};

	const patchUpload = (
		nonce: string,
		id: string,
		change: Partial<PendingUpload>,
	) => {
		return patchPending(nonce, (entry) => ({
			...entry,
			uploads: entry.uploads?.map((upload) =>
				upload.id === id ? { ...upload, ...change } : upload,
			),
		}));
	};

	const dropPending = (nonce: string) => {
		const dropped = untrack(pending).find((entry) => entry.nonce === nonce);

		if (!dropped) return;

		setPending((list) => list.filter((entry) => entry.nonce !== nonce));
		revokePreviews(dropped);
	};

	const adoptQueued = () => {
		const known = new Set(untrack(pending).map((entry) => entry.rkey));
		const adopted: PendingMessage[] = [];

		for (const entry of untrack(writes.outbox.entries)) {
			const op = entry.op;

			if (op.t !== "send" || op.channel !== ref || known.has(op.rkey)) {
				continue;
			}

			const nonce = outboxNonce(entry.seq);

			writes.sentNonces.set(op.rkey, nonce);

			adopted.push({
				nonce,
				rkey: op.rkey,
				channel: ref,
				text: op.text,
				facets: op.facets,
				parent: op.parent,
				attachments: op.attachments,
				...(op.suppressedEmbeds?.length
					? { suppressedEmbeds: op.suppressedEmbeds }
					: {}),
				uploads: op.files.length
					? op.files.map((file, index) => ({
							id: `${index}`,
							file: file.file,
							previewSrc: file.file.type.startsWith("image/")
								? URL.createObjectURL(file.file)
								: undefined,
							...(file.spoiler ? { spoiler: true } : {}),
							...(file.alt ? { alt: file.alt } : {}),
							progress: file.attachment ? 1 : 0,
							...(file.attachment ? { attachment: file.attachment } : {}),
						}))
					: undefined,
				createdAt: new Date(entry.createdAt).toISOString(),
				state: entry.failed ? "failed" : "pending",
				...(entry.failure ? { failure: entry.failure } : {}),
			});
		}

		const newest = adopted.at(-1);

		if (newest) {
			setPending((list) => [...list, ...adopted]);
			summaries.putSummary(summarizePending(newest, viewerDid()), true);
		}
	};

	const refuseSent = (rkey: string) => {
		const refused = untrack(state.messages).find(
			(message) => message.rkey === rkey && message.author.did === viewerDid(),
		);

		if (!refused) return;

		const drop = (list: readonly MessageView[]) => {
			return list.filter((entry) => entry.rkey !== rkey);
		};

		state.setMessages(drop);
		state.editLatest(drop);
		writes.outbox.enqueue({ t: "delete", channel: ref, rkey });

		writes.outbox.restoreFailed(
			{
				t: "send",
				channel: ref,
				rkey: nextTid(),
				text: refused.text,
				...(refused.facets?.length ? { facets: refused.facets } : {}),
				...(refused.parent && isVisibleParent(refused.parent)
					? {
							parent: refused.parent.rkey,
							parentAuthor: refused.parent.author.did,
						}
					: {}),
				...(refused.attachments?.length
					? { attachments: refused.attachments }
					: {}),
				files: [],
			},
			RATE_LIMITED,
		);

		adoptQueued();
	};

	return {
		refuseSent,
		retract,
		upsert,
		beforeWindow,
		replaceSummary,
		settlePending,
		settleEcho,
		rekeyPending,
		patchPending,
		patchUpload,
		dropPending,
		adoptQueued,
	};
};

export type FeedPending = ReturnType<typeof createFeedPending>;
