import {
	type EmojiFollowView,
	orderByKeys,
	reorderKeys,
} from "@colibri-social/sdk/emoji";
import { Button, ListGroup, SearchField, Skeleton } from "@colibri-social/ui";
import { EmojiFunnyCircleIcon } from "@solar-icons/solid/bold/emoji-funny-circle";
import { createMemo, createSignal, For, Show } from "solid-js";
import { packEmoji, ungroupedEmoji } from "../../../data/emoji";
import { emojiOwnerName } from "../../../data/emoji-store";
import { useData } from "../../../data/store";
import type { Platform } from "../../../screen/platform";
import {
	copyPackLink,
	createEmojiOptions,
	createEmojiUploader,
	createPackExpansion,
	EmojiPackSection,
	EmojiRows,
	matchesQuery,
} from "../../admin/emoji/emoji-shared";
import { useSettingsNav } from "../nav";
import { EmojiPackOrder, type OrderablePack } from "./emoji-pack-order";
import { FollowedEmoji } from "./followed-emoji";
import {
	OWN_EMOJI_DELETE_DESCRIPTION,
	ownEmoji,
	setEditingPack,
} from "./own-emoji";

export default function EmojiPacksPage(_props: { platform: Platform }) {
	const data = useData();
	const nav = useSettingsNav();
	const owner = ownEmoji(data);
	const [query, setQuery] = createSignal("");
	const uploader = createEmojiUploader(owner);
	const expansion = createPackExpansion(() => query().trim().length > 0);

	const options = createEmojiOptions(owner, {
		deleteDescription: OWN_EMOJI_DELETE_DESCRIPTION,
	});

	const ungrouped = createMemo(() => {
		const current = owner.view();

		if (!current) return [];

		return ungroupedEmoji(current).filter((emoji) =>
			matchesQuery(emoji, query()),
		);
	});

	const packs = createMemo(() => {
		const current = owner.view();

		if (!current) return [];

		const searching = query().trim().length > 0;

		return current.packs
			.map((pack) => ({
				pack,
				emojis: packEmoji(current, pack).filter((emoji) =>
					matchesQuery(emoji, query()),
				),
			}))
			.filter((section) => !searching || section.emojis.length > 0);
	});

	const followMatches = (follow: EmojiFollowView) => {
		const needle = query().trim().toLowerCase();

		if (!needle) return true;

		return (
			(follow.pack?.name.toLowerCase().includes(needle) ?? false) ||
			follow.emojis.some((emoji) => matchesQuery(emoji, query()))
		);
	};

	const follows = () => {
		return data.emoji.follows();
	};

	const empty = () => {
		return (
			!owner.loading() &&
			(owner.view()?.emojis.length ?? 0) === 0 &&
			(owner.view()?.packs.length ?? 0) === 0 &&
			follows().length === 0
		);
	};

	const noMatches = () => {
		return (
			!empty() &&
			query().trim().length > 0 &&
			ungrouped().length === 0 &&
			packs().length === 0 &&
			!follows().some(followMatches)
		);
	};

	const [reordering, setReordering] = createSignal(false);

	const packActions = (id: string, name: string) => {
		return [
			{
				label: "Edit Pack",
				"aria-label": `Edit Pack, ${name}`,
				onClick: () => openPack(id),
			},
			{
				label: "Copy Link",
				"aria-label": `Copy Link to ${name}`,
				onClick: () => void copyPackLink(id),
			},
		];
	};

	const orderablePacks = createMemo((): OrderablePack[] => {
		const current = owner.view();

		const own = (current?.packs ?? []).map((pack) => ({
			id: pack.id,
			name: pack.name,
			detail: "Yours",
			preview: current ? packEmoji(current, pack)[0]?.image : undefined,
		}));

		const followed = follows().flatMap((follow) => {
			if (follow.kind !== "pack" || !follow.pack) return [];

			return [
				{
					id: follow.subject,
					name: follow.pack.name,
					detail: `by ${emojiOwnerName(follow.owner)}`,
					preview: follow.emojis[0]?.image,
				},
			];
		});

		return orderByKeys(
			[...own, ...followed],
			data.preferences.emojiPackOrder(),
			(pack) => pack.id,
		);
	});

	const canReorder = () => {
		return orderablePacks().length > 1;
	};

	const saveOrder = (ids: string[]) => {
		return data.preferences.setEmojiPackOrder(
			reorderKeys(data.preferences.emojiPackOrder(), ids),
		);
	};

	const openPack = (pack?: string) => {
		setEditingPack(pack);
		nav.open("emojiPack");
	};

	return (
		<Show
			when={!reordering()}
			fallback={
				<EmojiPackOrder
					packs={orderablePacks()}
					onSave={saveOrder}
					onDone={() => setReordering(false)}
				/>
			}
		>
			<div class="@container/emoji-packs flex flex-col gap-6">
				<p class="m-0 text-sm text-muted-foreground">
					Emoji you upload and emoji you follow. You can use them in any Space
					that allows emoji from elsewhere.
				</p>
				<div class="grid grid-cols-1 gap-3 @md/emoji-packs:grid-cols-2">
					<uploader.Picker>
						{(pick) => (
							<Button block onClick={pick}>
								Upload Emoji
							</Button>
						)}
					</uploader.Picker>
					<Button variant="secondary" block onClick={() => openPack()}>
						Create new Pack
					</Button>
					<Show when={canReorder()}>
						<Button
							variant="secondary"
							block
							class="@md/emoji-packs:col-span-2"
							onClick={() => setReordering(true)}
						>
							Reorder Packs
						</Button>
					</Show>
				</div>
				<Show when={!empty()}>
					<SearchField
						aria-label="Search your emoji"
						placeholder="Search your emoji"
						value={query()}
						onChange={setQuery}
					/>
				</Show>
				<Show
					when={!owner.loading()}
					fallback={
						<div class="flex flex-col gap-2" aria-busy="true">
							<Skeleton class="h-4 w-24" />
							<Skeleton class="h-20 w-full rounded-control" />
						</div>
					}
				>
					<Show when={!empty()} fallback={<EmptyEmoji />}>
						<div class="flex flex-col gap-6">
							<Show when={ungrouped().length > 0}>
								<ListGroup label="Ungrouped" columns={2}>
									<EmojiRows
										admin={owner}
										emojis={ungrouped()}
										onMenu={options.show}
										variant="tile"
									/>
								</ListGroup>
							</Show>
							<For each={packs()}>
								{(section) => (
									<EmojiPackSection
										pack={section.pack}
										emojis={section.emojis}
										owner={owner}
										expansion={expansion}
										onMenu={options.show}
										columns={2}
										actions={packActions(section.pack.id, section.pack.name)}
									/>
								)}
							</For>
							<FollowedEmoji data={data} matches={followMatches} />
							<Show when={noMatches()}>
								<p class="m-0 py-6 text-center text-sm text-muted-foreground">
									{`No emoji match "${query().trim()}".`}
								</p>
							</Show>
						</div>
					</Show>
				</Show>
				<options.Overlay />
			</div>
		</Show>
	);
}

const EmptyEmoji = () => {
	return (
		<div class="flex flex-col items-center gap-2 px-6 py-10 text-center">
			<EmojiFunnyCircleIcon class="size-10 text-muted-foreground" />
			<p class="m-0 text-base font-semibold">No emoji yet</p>
			<p class="m-0 text-sm text-muted-foreground">
				Tap a custom emoji in a message to follow it, or upload your own.
			</p>
		</div>
	);
};
