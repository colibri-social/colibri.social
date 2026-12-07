import type {
	MemberView,
	ReactionEmojiRef,
	ReactionView,
} from "@colibri-social/sdk";
import {
	type Reaction,
	type ReactionGroup,
	type Reactor,
	shortestNameForSlug,
	slugForEmoji,
	stripSkinTone,
} from "@colibri-social/ui";
import { bridgePlatformName, displayNameOf } from "./authors";

type Members = ReadonlyMap<string, MemberView>;

export type CustomReactionEmoji = { id?: string; name: string; src: string };

export type ReactionEmoji = {
	emoji: string;
	customEmoji?: ReactionEmojiRef;
};

export type ResolveReactionEmoji = (
	reaction: ReactionEmoji,
) => CustomReactionEmoji | undefined;

const SHORTCODE = /^:([A-Za-z0-9_-]{1,64}):$/;
const LOCAL_NAME = /^[a-z0-9_]{2,32}$/;

export const reactionShortcode = (emoji: string) => {
	return SHORTCODE.exec(emoji)?.[1];
};

export const foreignReactionEmoji = (reaction: ReactionEmoji) => {
	const name = reactionShortcode(reaction.emoji);

	return !!name && !reaction.customEmoji && !LOCAL_NAME.test(name);
};

export const customReactionResolver = (
	byName: ((name: string) => CustomReactionEmoji | undefined) | undefined,
	byUri?: (uri: string) => CustomReactionEmoji | undefined,
): ResolveReactionEmoji => {
	return (reaction) => {
		const name = reactionShortcode(reaction.emoji);

		if (!name) return undefined;

		const uri = reaction.customEmoji?.uri;

		return uri ? byUri?.(uri) : byName?.(name);
	};
};

const unicodeName = (emoji: string) => {
	const slug = slugForEmoji(emoji) ?? slugForEmoji(stripSkinTone(emoji));

	return slug ? shortestNameForSlug(slug) : undefined;
};

const reactionName = (
	reaction: ReactionEmoji,
	resolve?: ResolveReactionEmoji,
) => {
	return (
		resolve?.(reaction)?.name ??
		reactionShortcode(reaction.emoji) ??
		unicodeName(reaction.emoji)
	);
};

export const reactionFor = (
	reactions: readonly ReactionView[] | undefined,
	emoji: string,
): ReactionView | undefined => {
	return reactions?.find((reaction) => reaction.emoji === emoji);
};

export const pickedReactionAdds = (
	reactions: readonly ReactionView[] | undefined,
	emoji: string,
) => {
	return !reactionFor(reactions, emoji)?.viewerReacted;
};

const reactorDids = (reaction: ReactionView) => {
	return (reaction.reactors ?? []).map((value) => String(value));
};

export const toReactions = (
	reactions: readonly ReactionView[] = [],
	members: Members,
	resolve?: ResolveReactionEmoji,
): Reaction[] => {
	return reactions
		.filter((reaction) => reaction.count > 0)
		.map((reaction) => ({
			emoji: reaction.emoji,
			label: reactionName(reaction, resolve),
			count: reaction.count,
			mine: !!reaction.viewerReacted,
			reactors: [
				...reactorDids(reaction).map((did) => {
					const member = members.get(did);

					return displayNameOf(member?.actor, member);
				}),
				...(reaction.bridgedReactors ?? []).map((bridged) => bridged.name),
			],
		}));
};

export const toReactionGroups = (
	reactions: readonly ReactionView[] = [],
	members: Members,
	viewer: string,
	resolve?: ResolveReactionEmoji,
	unavailable?: (reaction: ReactionEmoji) => boolean,
): ReactionGroup[] => {
	return reactions
		.filter((reaction) => reaction.count > 0)
		.map((reaction) => {
			const local: Reactor[] = reactorDids(reaction).map((did) => {
				const member = members.get(did);

				return {
					id: did,
					name: displayNameOf(member?.actor, member),
					handle: member?.actor.handle,
					avatarSrc: member?.actor.avatar,
					mine: did === viewer,
				};
			});

			const bridged: Reactor[] = (reaction.bridgedReactors ?? []).map(
				(entry) => ({
					id: `${entry.registration}:${entry.remoteId}`,
					name: entry.name,
					via: bridgePlatformName(entry.platform),
				}),
			);

			const custom = resolve?.(reaction);

			return {
				emoji: reaction.emoji,
				src: custom?.src,
				name: custom?.name,
				custom: reactionShortcode(reaction.emoji) !== undefined || undefined,
				unavailable:
					(!custom &&
						(foreignReactionEmoji(reaction) || unavailable?.(reaction))) ||
					undefined,
				count: reaction.count,
				reactors: [...local, ...bridged],
			};
		});
};
