import { orderByKeys } from "@colibri-social/sdk/emoji";
import { createMemo, createSignal } from "solid-js";
import type { DataStore } from "../../../data/store";
import type { EmojiCatalogOwner } from "../../admin/emoji-pack/pack-editor";

const [editingPack, setEditingPack] = createSignal<string>();

export { editingPack, setEditingPack };

export const ownEmoji = (data: DataStore): EmojiCatalogOwner => {
	const catalog = () => {
		return data.emoji.own();
	};

	const view = createMemo(() => {
		const current = catalog().value();

		if (!current) return undefined;

		return {
			...current,
			packs: orderByKeys(
				current.packs,
				data.preferences.emojiPackOrder(),
				(pack) => pack.id,
			),
		};
	});

	const takenNames = createMemo(
		() => new Set((view()?.emojis ?? []).map((emoji) => emoji.name)),
	);

	return {
		owner: () => data.viewer.did,
		data,
		view,
		loading: () => catalog().loading() && !view(),
		takenNames,
		uploaderOf: () => undefined,
	};
};

export const OWN_EMOJI_DELETE_DESCRIPTION =
	"It's removed from your emoji, and messages that use it show the plain shortcode.";
