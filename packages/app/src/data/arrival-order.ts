import {
	type MessageView,
	placementOf,
	type SpaceRef,
} from "@colibri-social/sdk";

export type ArrivalOrder = {
	confirm: (channel: SpaceRef, rkey: string, sentAt?: number) => void;
	arrive: (channel: SpaceRef, rkey: string) => void;
	order: (
		channel: SpaceRef,
		messages: readonly MessageView[],
	) => readonly MessageView[];
};

type Arrival = { rkey: string; at: number };

const SEQ_WIDTH = 10;
const SAME_TIME_MS = 750;
const RECENT_MS = 60_000;

export const createArrivalOrder = (): ArrivalOrder => {
	const anchors = new Map<SpaceRef, string>();
	const placements = new Map<SpaceRef, Map<string, string>>();
	const recent = new Map<SpaceRef, Arrival[]>();
	let seq = 0;

	const keyOf = (held: Map<string, string>, message: MessageView) => {
		return held.get(message.rkey) ?? placementOf(message);
	};

	const placementsOf = (channel: SpaceRef) => {
		let held = placements.get(channel);

		if (!held) {
			held = new Map();
			placements.set(channel, held);
		}

		return held;
	};

	const after = (key: string) => {
		seq += 1;

		return `${key}~${String(seq).padStart(SEQ_WIDTH, "0")}`;
	};

	const recordArrival = (channel: SpaceRef, rkey: string) => {
		const now = Date.now();

		const kept = (recent.get(channel) ?? []).filter(
			(entry) => now - entry.at <= RECENT_MS,
		);

		kept.push({ rkey, at: now });
		recent.set(channel, kept);
	};

	const sameTimeArrival = (channel: SpaceRef, rkey: string, sentAt: number) => {
		let newest: string | undefined;

		for (const entry of recent.get(channel) ?? []) {
			const close = entry.at >= sentAt && entry.at - sentAt <= SAME_TIME_MS;

			if (close && entry.rkey > rkey && (!newest || entry.rkey > newest)) {
				newest = entry.rkey;
			}
		}

		return newest;
	};

	return {
		confirm: (channel, rkey, sentAt) => {
			const beside =
				sentAt === undefined
					? undefined
					: sameTimeArrival(channel, rkey, sentAt);

			let key = rkey;

			if (beside) {
				key = after(beside);
				placementsOf(channel).set(rkey, key);
			}

			const current = anchors.get(channel);

			if (!current || key > current) anchors.set(channel, key);
		},
		arrive: (channel, rkey) => {
			recordArrival(channel, rkey);

			const anchor = anchors.get(channel);

			if (!anchor || rkey >= anchor) return;

			const held = placementsOf(channel);

			if (held.has(rkey)) return;

			held.set(rkey, after(anchor));
		},
		order: (channel, messages) => {
			const held = placements.get(channel);

			if (!held || held.size === 0) return messages;

			if (!messages.some((message) => held.has(message.rkey))) {
				return messages;
			}

			return messages
				.map((message, index) => ({
					message,
					index,
					key: keyOf(held, message),
				}))
				.sort((left, right) =>
					left.key < right.key
						? -1
						: left.key > right.key
							? 1
							: left.index - right.index,
				)
				.map((entry) => entry.message);
		},
	};
};

export const withArrivalOrder = (
	messages: () => readonly MessageView[],
	arrivals: ArrivalOrder,
	channel: SpaceRef,
): (() => readonly MessageView[]) => {
	let lastMessages: readonly MessageView[] | undefined;
	let lastResult: readonly MessageView[] = [];

	return () => {
		const current = messages();

		if (current === lastMessages) return lastResult;

		lastMessages = current;
		lastResult = arrivals.order(channel, current);

		return lastResult;
	};
};
