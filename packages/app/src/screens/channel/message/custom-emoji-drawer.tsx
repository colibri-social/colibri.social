import { clientOrigin } from "@colibri-social/lib";
import type { Did } from "@colibri-social/sdk";
import { repoOfUri, rkeyOfUri } from "@colibri-social/sdk/emoji";
import {
	CustomEmojiDrawer,
	type CustomEmojiSummaryDetails,
	type RichTextCustomEmoji,
	toast,
} from "@colibri-social/ui";
import { createMemo, createSignal, Show } from "solid-js";
import {
	createFetchedOwner,
	knownOwner,
} from "../../../data/emoji/pack-preview";
import { emojiOwnerName, OWN_EMOJI_LABEL } from "../../../data/emoji-store";
import type { DataStore } from "../../../data/store";
import { openAppLink } from "../../../native/deep-links";
import { usePlatform } from "../../../screen/platform";
import { packPath } from "../../../shell/layers";

export const createCustomEmojiDrawer = (options: {
	data: DataStore;
	community: () => Did | undefined;
}) => {
	const { data } = options;
	const [target, setTarget] = createSignal<RichTextCustomEmoji>();
	const [focused, setFocused] = createSignal<string>();
	const [open, setOpen] = createSignal(false);
	const [focuses, setFocuses] = createSignal(0);
	const [anchor, setAnchor] = createSignal<HTMLElement>();
	const platform = usePlatform();

	const infoOf = (source: string) => {
		const owner = repoOfUri(source);
		const packFollow = data.emoji.packFollowOf(source);

		const pack =
			data.emoji
				.ownerCatalog(source)
				?.value()
				?.packs.find((entry) => entry.emojis.includes(source)) ??
			packFollow?.pack;

		const direct = data.emoji.followOf(source);

		const space = (data.communities.value() ?? []).find(
			(entry) => entry.did === owner,
		);

		const followOwner = (direct ?? packFollow)?.owner;
		const own = owner === data.viewer.did;

		return {
			own,
			sourceLabel: own
				? pack
					? undefined
					: OWN_EMOJI_LABEL
				: (space?.name ??
					(followOwner ? emojiOwnerName(followOwner) : undefined)),
			pack,
			coveredByPack: !direct && !!packFollow,
			followed: !!direct || !!packFollow,
		};
	};

	const fetchedOwner = createFetchedOwner(data, () => {
		focuses();

		const source = focused();
		const did = source ? repoOfUri(source) || undefined : undefined;

		return did && !knownOwner(data, did) ? did : undefined;
	});

	const ownerHandle = (source: string) => {
		const did = repoOfUri(source);

		if (!did) return undefined;

		const owner = knownOwner(data, did) ?? fetchedOwner();

		return owner?.did === did && owner.handle ? owner.handle : undefined;
	};

	const fail = (message: string) => {
		return (error: unknown) => {
			toast.error(message);

			throw error;
		};
	};

	const showPack = (id: string) => {
		openAppLink(
			`${clientOrigin()}${packPath({ did: repoOfUri(id), rkey: rkeyOfUri(id) })}`,
		);
	};

	const details = (
		source: string,
		close: () => void,
	): CustomEmojiSummaryDetails => {
		const info = infoOf(source);
		const pack = info.pack;

		const onFollowChange = async (follow: boolean) => {
			await (follow
				? data.emoji.follow(source)
				: data.emoji.unfollow(source)
			).catch(fail("Couldn't update your emoji"));
		};

		return {
			handle: ownerHandle(source),
			source: info.sourceLabel,
			packName: pack?.name,
			followed: info.followed,
			onFollowChange:
				info.own || info.coveredByPack ? undefined : onFollowChange,
			onShowPack: pack
				? () => {
						close();
						showPack(pack.id);
					}
				: undefined,
		};
	};

	const focus = (source: string) => {
		setFocused(source);
		setFocuses((count) => count + 1);
		void data.emoji.library();
		void data.emoji.ownerCatalog(source);
	};

	const targetDetails = createMemo(() => {
		const id = target()?.id;

		return id ? details(id, () => setOpen(false)) : undefined;
	});

	const Overlay = () => {
		return (
			<Show when={target()}>
				{(emoji) => (
					<CustomEmojiDrawer
						platform={platform()}
						anchorElement={anchor()}
						open={open()}
						onOpenChange={setOpen}
						name={emoji().name}
						src={emoji().src}
						alt={emoji().alt}
						handle={targetDetails()?.handle}
						source={targetDetails()?.source}
						packName={targetDetails()?.packName}
						followed={targetDetails()?.followed}
						onFollowChange={targetDetails()?.onFollowChange}
						onShowPack={targetDetails()?.onShowPack}
					/>
				)}
			</Show>
		);
	};

	return {
		open: (emoji: RichTextCustomEmoji, element?: HTMLElement) => {
			setAnchor(element);
			setTarget(emoji);
			setOpen(true);

			if (emoji.id) focus(emoji.id);
			else void data.emoji.library();
		},
		Overlay,
		details,
		focus,
	};
};
