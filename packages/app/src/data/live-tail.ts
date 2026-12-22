import {
	type BridgedReactor,
	type Did,
	type MessageView,
	placementOf,
	type ReactionEmojiRef,
	type ReactionView,
	type SpaceRef,
} from "@colibri-social/sdk";

export const TAIL_PER_CHANNEL = 50;
const TAIL_TOTAL = 2_000;

export type Tail = {
	messages: readonly MessageView[];
	cursor?: string;
	after?: string;
	epoch?: string;
};

export type Reaction = {
	rkey: string;
	author?: Did;
	emoji: string;
	customEmoji?: ReactionEmojiRef;
	actor: Did;
	bridged?: BridgedReactor;
	add: boolean;
	viewer: Did;
};

export const placeMessage = (
	list: readonly MessageView[],
	message: MessageView,
): MessageView[] => {
	const index = list.findIndex((entry) => entry.rkey === message.rkey);

	if (index >= 0) {
		const next = list.slice();

		next[index] = message;

		return next;
	}

	const next = list.slice();
	const placement = placementOf(message);
	const at = next.findIndex((entry) => placementOf(entry) > placement);

	if (at < 0) next.push(message);
	else next.splice(at, 0, message);

	return next;
};

const sameBridgedReactor = (a: BridgedReactor, b: BridgedReactor) => {
	return a.registration === b.registration && a.remoteId === b.remoteId;
};

const reactBridged = (
	message: MessageView,
	reaction: Omit<Reaction, "rkey" | "author">,
	bridged: BridgedReactor,
): MessageView => {
	const { emoji, customEmoji, add } = reaction;
	const reactions = message.reactions.slice();
	const index = reactions.findIndex((entry) => entry.emoji === emoji);
	const current = reactions[index];
	const listed = current?.bridgedReactors ?? [];
	const present = listed.some((entry) => sameBridgedReactor(entry, bridged));

	if (add === present) return message;

	if (add) {
		const next: ReactionView = current
			? {
					...current,
					count: current.count + 1,
					bridgedReactors: [...listed, bridged],
				}
			: {
					emoji,
					count: 1,
					reactors: [],
					bridgedReactors: [bridged],
					...(customEmoji ? { customEmoji } : {}),
				};

		if (!next.customEmoji && customEmoji) next.customEmoji = customEmoji;

		if (current) reactions[index] = next;
		else reactions.push(next);

		return { ...message, reactions };
	}

	const next = {
		...current,
		count: current.count - 1,
		bridgedReactors: listed.filter(
			(entry) => !sameBridgedReactor(entry, bridged),
		),
	};

	if (next.count <= 0) reactions.splice(index, 1);
	else reactions[index] = next;

	return { ...message, reactions };
};

export const reactTo = (
	message: MessageView,
	reaction: Omit<Reaction, "rkey" | "author">,
): MessageView => {
	const { emoji, customEmoji, actor, bridged, add, viewer } = reaction;

	if (bridged) return reactBridged(message, reaction, bridged);

	const reactions = message.reactions.slice();
	const index = reactions.findIndex((entry) => entry.emoji === emoji);
	const current = reactions[index];

	if (add) {
		if (current?.reactors.includes(actor)) return message;
		if (actor === viewer && current?.viewerReacted) return message;

		const next: ReactionView = current
			? {
					...current,
					count: current.count + 1,
					reactors: [...current.reactors, actor],
				}
			: {
					emoji,
					count: 1,
					reactors: [actor],
					...(customEmoji ? { customEmoji } : {}),
				};

		if (!next.customEmoji && customEmoji) next.customEmoji = customEmoji;
		if (actor === viewer) next.viewerReacted = true;

		if (current) reactions[index] = next;
		else reactions.push(next);
	} else {
		const ownReaction = actor === viewer && current?.viewerReacted;

		if (!current?.reactors.includes(actor) && !ownReaction) return message;

		const next = {
			...current,
			count: current.count - 1,
			reactors: current.reactors.filter((did) => did !== actor),
			viewerReacted: actor === viewer ? false : current.viewerReacted,
		};

		if (next.count <= 0) reactions.splice(index, 1);
		else reactions[index] = next;
	}

	return { ...message, reactions };
};

export const reactIn = (list: readonly MessageView[], reaction: Reaction) => {
	let changed = false;

	const next = list.map((message) => {
		if (message.rkey !== reaction.rkey) return message;

		if (reaction.author && message.author.did !== reaction.author) {
			return message;
		}

		const reacted = reactTo(message, reaction);

		if (reacted !== message) changed = true;

		return reacted;
	});

	return changed ? next : list;
};

const trimmed = (tail: Tail, limit: number): Tail => {
	if (tail.messages.length <= limit) return tail;

	const messages = tail.messages.slice(-limit);
	const before = tail.messages[tail.messages.length - limit - 1];
	const after = before && placementOf(before);

	return {
		...tail,
		messages,
		cursor: messages[0] && placementOf(messages[0]),
		...(after ? { after } : {}),
	};
};

export const createLiveTails = (
	options: {
		perChannel?: number;
		total?: number;
		onEvict?: (ref: SpaceRef) => void;
	} = {},
) => {
	const perChannel = options.perChannel ?? TAIL_PER_CHANNEL;
	const total = options.total ?? TAIL_TOTAL;
	const tails = new Map<SpaceRef, Tail>();
	let count = 0;

	const drop = (ref: SpaceRef) => {
		const current = tails.get(ref);

		if (!current) return undefined;

		tails.delete(ref);
		count -= current.messages.length;

		return current;
	};

	const put = (ref: SpaceRef, tail: Tail) => {
		drop(ref);

		const kept = trimmed(tail, perChannel);

		tails.set(ref, kept);
		count += kept.messages.length;

		for (const oldest of tails.keys()) {
			if (count <= total || oldest === ref) break;

			drop(oldest);
			options.onEvict?.(oldest);
		}
	};

	const edit = (
		ref: SpaceRef,
		change: (messages: readonly MessageView[]) => readonly MessageView[],
	) => {
		const current = tails.get(ref);

		if (!current) return;

		const messages = change(current.messages);

		if (messages !== current.messages) put(ref, { ...current, messages });
	};

	return {
		peek: (ref: SpaceRef) => tails.get(ref),
		has: (ref: SpaceRef) => tails.has(ref),
		take: drop,
		put,
		append: (
			ref: SpaceRef,
			message: MessageView,
			start?: { epoch: string; after: string },
		) => {
			const current = tails.get(ref);

			if (current) {
				put(ref, {
					...current,
					messages: placeMessage(current.messages, message),
				});

				return;
			}

			put(ref, {
				messages: [message],
				cursor: placementOf(message),
				...start,
			});
		},
		update: (ref: SpaceRef, message: MessageView) =>
			edit(ref, (messages) =>
				messages.some((entry) => entry.rkey === message.rkey)
					? placeMessage(messages, message)
					: messages,
			),
		remove: (ref: SpaceRef, rkey: string) =>
			edit(ref, (messages) =>
				messages.some((entry) => entry.rkey === rkey)
					? messages.filter((entry) => entry.rkey !== rkey)
					: messages,
			),
		react: (ref: SpaceRef, reaction: Reaction) =>
			edit(ref, (messages) => reactIn(messages, reaction)),
		dropWhere: (match: (ref: SpaceRef) => boolean) => {
			for (const ref of [...tails.keys()]) if (match(ref)) drop(ref);
		},
		clear: () => {
			tails.clear();
			count = 0;
		},
		size: () => count,
	};
};
