import type { MessageView, SpaceRef } from "@colibri-social/sdk";

const OWN_REACTION_ECHO_MS = 15_000;

export const reactionKeyOf = (ref: SpaceRef, rkey: string, emoji: string) => {
	return `${ref}\n${rkey}\n${emoji}`;
};

export const createOwnReactions = () => {
	const reactionKeys = new Map<string, string>();

	const ownReactionOps = new Map<
		string,
		{ ops: number; timer?: ReturnType<typeof setTimeout> }
	>();

	const beginOwnReaction = (key: string) => {
		const current = ownReactionOps.get(key) ?? { ops: 0 };

		if (current.timer) clearTimeout(current.timer);

		ownReactionOps.set(key, { ops: current.ops + 1 });
	};

	const endOwnReaction = (key: string) => {
		const current = ownReactionOps.get(key);

		if (!current) return;

		const ops = current.ops - 1;

		if (ops > 0) {
			ownReactionOps.set(key, { ops });

			return;
		}

		const timer = setTimeout(() => {
			if (ownReactionOps.get(key)?.timer === timer) {
				ownReactionOps.delete(key);
			}
		}, OWN_REACTION_ECHO_MS);

		ownReactionOps.set(key, { ops: 0, timer });
	};

	const keepOwnReactions = (
		ref: SpaceRef,
		existing: MessageView,
		incoming: MessageView,
	): MessageView => {
		if (ownReactionOps.size === 0) return incoming;

		const prefix = reactionKeyOf(ref, incoming.rkey, "");
		const held = new Set<string>();

		for (const key of ownReactionOps.keys()) {
			if (key.startsWith(prefix)) held.add(key.slice(prefix.length));
		}

		if (held.size === 0) return incoming;

		const kept = new Map(
			existing.reactions
				.filter((reaction) => held.has(reaction.emoji))
				.map((reaction) => [reaction.emoji, reaction]),
		);

		const reactions = incoming.reactions.flatMap((reaction) => {
			if (!held.has(reaction.emoji)) return [reaction];

			const own = kept.get(reaction.emoji);

			kept.delete(reaction.emoji);

			return own ? [own] : [];
		});

		return { ...incoming, reactions: [...reactions, ...kept.values()] };
	};

	return {
		reactionKeys,
		beginOwnReaction,
		endOwnReaction,
		keepOwnReactions,
		isOwnReaction: (key: string) => ownReactionOps.has(key),
		dispose: () => {
			for (const { timer } of ownReactionOps.values()) {
				if (timer) clearTimeout(timer);
			}

			ownReactionOps.clear();
		},
	};
};

export type OwnReactions = ReturnType<typeof createOwnReactions>;
