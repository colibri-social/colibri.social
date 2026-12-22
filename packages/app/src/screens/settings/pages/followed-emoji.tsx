import { classifyThrown, createLogger } from "@colibri-social/lib";
import type { EmojiFollowView } from "@colibri-social/sdk/emoji";
import { FollowedEmojiRow, ListGroup, toast } from "@colibri-social/ui";
import { createMemo, createSignal, For, Show } from "solid-js";
import { emojiOwnerName } from "../../../data/emoji-store";
import type { DataStore } from "../../../data/store";
import { copyPackLink } from "../../admin/emoji/emoji-shared";

const log = createLogger("followed-emoji");

const FOLLOWED_EMOJI_COPY = {
	packs: "Followed packs",
	emoji: "Followed emoji",
	removeFailed: "Couldn't remove it. Try again.",
	missingPack: "Deleted pack",
	missingEmoji: "Deleted emoji",
	unreachablePack: "Pack unavailable",
	unreachableEmoji: "Emoji unavailable",
	missing: "Its owner deleted it.",
	unreachable: "It can't be loaded right now.",
} as const;

const titleOf = (follow: EmojiFollowView) => {
	if (follow.state === "available") {
		if (follow.kind === "pack") return follow.pack?.name ?? "";

		const emoji = follow.emojis[0];

		return emoji ? `:${emoji.name}:` : "";
	}

	if (follow.state === "missing") {
		return follow.kind === "pack"
			? FOLLOWED_EMOJI_COPY.missingPack
			: FOLLOWED_EMOJI_COPY.missingEmoji;
	}

	return follow.kind === "pack"
		? FOLLOWED_EMOJI_COPY.unreachablePack
		: FOLLOWED_EMOJI_COPY.unreachableEmoji;
};

const detailOf = (follow: EmojiFollowView) => {
	if (follow.state === "missing") return FOLLOWED_EMOJI_COPY.missing;
	if (follow.state === "unreachable") return FOLLOWED_EMOJI_COPY.unreachable;

	const owner = `by ${emojiOwnerName(follow.owner)}`;

	if (follow.kind !== "pack") return owner;

	return `${owner} · ${follow.emojis.length} emoji`;
};

const FollowRow = (props: { data: DataStore; follow: EmojiFollowView }) => {
	const [busy, setBusy] = createSignal(false);

	const previews = () => {
		return props.follow.state === "available"
			? props.follow.emojis.slice(0, 3).map((emoji) => emoji.image)
			: [];
	};

	const shareable = () => {
		return props.follow.kind === "pack" && props.follow.state === "available";
	};

	const remove = async () => {
		setBusy(true);

		try {
			await props.data.emoji.unfollow(props.follow.subject);
		} catch (error) {
			log.warn("removing a follow failed", {
				code: classifyThrown(error, { method: "emoji.putFollow" }).code,
			});

			toast.error(FOLLOWED_EMOJI_COPY.removeFailed);
		} finally {
			setBusy(false);
		}
	};

	return (
		<FollowedEmojiRow
			variant="card"
			data-emoji-follow={props.follow.subject}
			data-follow-state={props.follow.state}
			kind={props.follow.kind}
			title={titleOf(props.follow)}
			detail={detailOf(props.follow)}
			previews={previews()}
			removing={busy()}
			onRemove={() => void remove()}
			onCopyLink={
				shareable() ? () => void copyPackLink(props.follow.subject) : undefined
			}
		/>
	);
};

export const FollowedEmoji = (props: {
	data: DataStore;
	matches: (follow: EmojiFollowView) => boolean;
}) => {
	const follows = createMemo(() =>
		props.data.emoji.follows().filter(props.matches),
	);

	const packs = () => {
		return follows().filter((follow) => follow.kind === "pack");
	};

	const singles = () => {
		return follows().filter((follow) => follow.kind === "emoji");
	};

	return (
		<>
			<Show when={packs().length > 0}>
				<ListGroup label={FOLLOWED_EMOJI_COPY.packs} cards>
					<For each={packs()}>
						{(follow) => <FollowRow data={props.data} follow={follow} />}
					</For>
				</ListGroup>
			</Show>
			<Show when={singles().length > 0}>
				<ListGroup label={FOLLOWED_EMOJI_COPY.emoji} cards>
					<For each={singles()}>
						{(follow) => <FollowRow data={props.data} follow={follow} />}
					</For>
				</ListGroup>
			</Show>
		</>
	);
};
