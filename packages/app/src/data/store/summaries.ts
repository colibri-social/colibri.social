import {
	classifyThrown,
	createLogger,
	isFutureDated,
	isThreadSpace,
} from "@colibri-social/lib";
import type { Did, SpaceRef } from "@colibri-social/sdk";
import { untrack } from "solid-js";
import {
	type ChannelSummary,
	isWithheldFrom,
	newerSummary,
	summarizeMessage,
} from "../channel-summary";
import { createLiveTails } from "../live-tail";
import { createRecordStore } from "../record-store";
import type { StoreCore } from "./core";
import { communityOfRef, messageKey } from "./helpers";

const log = createLogger("store");

export const createSummaries = (core: StoreCore) => {
	const { source, viewer, channels, currentEpoch } = core;
	const summaryAnchors = new Map<SpaceRef, { rkey: string; epoch: string }>();

	const tails = createLiveTails({
		onEvict: (ref) => summaryAnchors.delete(ref),
	});

	const summaries = createRecordStore<ChannelSummary>();
	const lastMessages = summaries.state;
	const deletedMessages = new Set<string>();
	const movedMessages = new Set<string>();

	const isDeletedSummary = (summary: ChannelSummary) => {
		const key = messageKey(summary.channel, summary.rkey);

		return deletedMessages.has(key) || movedMessages.has(key);
	};

	const putSummary = (summary: ChannelSummary, own = false) => {
		if (!own && isFutureDated(summary)) return;
		if (isDeletedSummary(summary)) return;

		if (newerSummary(lastMessages[summary.channel], summary)) {
			summaries.put(summary.channel, summary);
		}
	};

	const isUnsent = (ref: SpaceRef, rkey: string) => {
		return untrack(() => channels.get(ref)?.pending() ?? []).some(
			(entry) => entry.rkey === rkey,
		);
	};

	const isReplaceable = (ref: SpaceRef, known: string | undefined) => {
		const current = untrack(() => lastMessages[ref]?.rkey);

		return !!current && current === known && !isUnsent(ref, current);
	};

	const dropSummary = (ref: SpaceRef, known: string | undefined) => {
		if (isReplaceable(ref, known)) summaries.remove(ref);
	};

	const summariesIn = (community: Did) => {
		return Object.entries(lastMessages).flatMap(([channel, summary]) =>
			summary && communityOfRef(channel as SpaceRef) === community
				? [[channel as SpaceRef, summary.rkey] as const]
				: [],
		);
	};

	const anchorSummary = (summary: ChannelSummary, epoch?: string) => {
		const ref = summary.channel;

		if (epoch === undefined || isThreadSpace(ref) || tails.has(ref)) return;
		if (untrack(() => channels.get(ref)?.ready())) return;

		summaryAnchors.set(ref, { rkey: summary.rkey, epoch });
	};

	const loadSummaries = (community: Did, only?: SpaceRef): Promise<void> => {
		const epoch = currentEpoch();

		const before = new Map(
			untrack(() => summariesIn(community)).filter(
				([channel]) => !only || channel === only,
			),
		);

		return source.listChannelSummaries(community).then(
			(list) => {
				const seen = new Set<string>();

				for (const summary of list) {
					seen.add(summary.channel);

					if (only && summary.channel !== only) continue;
					if (isFutureDated(summary)) continue;
					if (isDeletedSummary(summary)) continue;

					anchorSummary(summary, epoch);

					if (isReplaceable(summary.channel, before.get(summary.channel))) {
						summaries.put(summary.channel, summary);
					} else putSummary(summary);
				}

				const current = only && untrack(() => lastMessages[only]);

				if (only && current && isDeletedSummary(current)) {
					summaries.remove(only);
				}

				for (const [channel, rkey] of before) {
					if (!seen.has(channel)) dropSummary(channel, rkey);
				}
			},
			(thrown: unknown) =>
				log.warn("channel summaries failed", {
					code: classifyThrown(thrown, { method: "channel.listSummaries" })
						.code,
				}),
		);
	};

	const newestRemaining = (ref: SpaceRef, excluded: ReadonlySet<string>) => {
		const channel = channels.get(ref);

		if (!channel || !untrack(channel.ready) || untrack(channel.hasNewer)) {
			return undefined;
		}

		return untrack(channel.messages).findLast(
			(message) =>
				!excluded.has(message.rkey) &&
				!isFutureDated(message) &&
				!isWithheldFrom(message, viewer.did),
		);
	};

	const movedOut = (ref: SpaceRef, rkeys: readonly string[]) => {
		for (const rkey of rkeys) movedMessages.add(messageKey(ref, rkey));

		const current = untrack(() => lastMessages[ref]);

		if (!current || !rkeys.includes(current.rkey)) return;

		const fallback = newestRemaining(ref, new Set(rkeys));

		if (fallback) summaries.put(ref, summarizeMessage(fallback, ref));
		else summaries.remove(ref);

		void loadSummaries(communityOfRef(ref), ref);
	};

	const movedBack = (ref: SpaceRef, rkey: string) => {
		movedMessages.delete(messageKey(ref, rkey));
	};

	const forgetLive = (match: (ref: SpaceRef) => boolean) => {
		tails.dropWhere(match);

		for (const ref of [...summaryAnchors.keys()]) {
			if (match(ref)) summaryAnchors.delete(ref);
		}
	};

	return {
		summaryAnchors,
		tails,
		summaries,
		lastMessages,
		deletedMessages,
		putSummary,
		dropSummary,
		loadSummaries,
		movedOut,
		movedBack,
		forgetLive,
	};
};

export type Summaries = ReturnType<typeof createSummaries>;
