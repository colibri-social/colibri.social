import {
	type ChannelView,
	type CommunityView,
	TEXT_CHANNEL,
} from "@colibri-social/sdk";
import { onCleanup } from "solid-js";
import { channelSlug, spaceKey } from "../../data/ids";
import type { DataStore, SpaceData } from "../../data/store";
import { openSettings } from "../../native/settings-shortcut";
import { displayOrder } from "../text-channel";
import type { DesktopShell } from "./context";
import { isCovered } from "./desktop-route";

type Direction = -1 | 1;
type Filter = "all" | "unread" | "mentions";

const orderedChannels = (space: SpaceData) => {
	return displayOrder(space.channels.value() ?? [], space.categories.value());
};

const readableText = (channel: ChannelView) => {
	return channel.type === TEXT_CHANNEL && channel.viewer.canRead !== false;
};

const blocked = [
	"[role=dialog]",
	"[role=alertdialog]",
	"[role=menu]",
	"[role=listbox]",
	"[aria-modal=true]",
	"dialog[open]",
	"[data-nested-layer][data-expanded]:not([role=tooltip])",
	"[data-reorder-mode]",
	"[data-message-selection-bar]",
	"[data-suggestions]",
].join(",");

export const installKeyboardNavigation = (
	data: DataStore,
	{ stack, shortcuts, showShortcuts }: DesktopShell,
	rail: {
		pendingSpace: () => string | undefined;
		selectSpace: (
			target: Pick<CommunityView, "did">,
			commit?: () => void,
		) => void;
	},
) => {
	const open = (space: string, channel: ChannelView) => {
		stack.navigator.push({
			kind: "chat",
			space,
			channel: channelSlug(channel),
			channelType: channel.type,
		});
	};

	const moveSpace = (direction: Direction) => {
		const communities = data.communities.value() ?? [];

		const active = rail.pendingSpace() ?? stack.route().root.space;
		const index = communities.findIndex((item) => spaceKey(item) === active);

		if (index < 0 || communities.length < 2) return;

		const target =
			communities[
				(index + direction + communities.length) % communities.length
			];

		rail.selectSpace(target);
	};

	const moveChannel = (direction: Direction, filter: Filter) => {
		const { chat, root } = stack.route();
		const communities = data.communities.value() ?? [];
		const current = communities.find((item) => spaceKey(item) === root.space);

		if (!current) return;

		// Keep the current row as the starting point even if it is muted or already read.
		const scope = filter === "all" ? [current] : communities;

		const rows = scope.flatMap((community) => {
			const space = data.space(community);

			return orderedChannels(space).map((channel) => ({ space, channel }));
		});

		const anchor = rows.findIndex(
			({ space, channel }) =>
				spaceKey(space.community) === root.space &&
				channelSlug(channel) === chat?.channel,
		);

		const start = anchor < 0 && direction === -1 ? rows.length : anchor;

		for (let step = 1; step <= rows.length; step++) {
			const index = (start + direction * step + rows.length) % rows.length;

			if (index === anchor) break;

			const { space, channel } = rows[index];
			const key = spaceKey(space.community);

			if (!readableText(channel)) continue;

			if (filter !== "all") {
				if (
					data.spaceNotifications.isMuted(key) ||
					data.isMuted(channel.space)
				) {
					continue;
				}

				const state = space.unread(channelSlug(channel));

				if (filter === "mentions" ? !state.mentions : !state.hasUnread) {
					continue;
				}
			}

			if (key === root.space) open(key, channel);
			else rail.selectSpace(space.community, () => open(key, channel));

			return;
		}
	};

	const actions = {
		"shortcuts.open": showShortcuts,
		"settings.open": () => openSettings(stack.navigator),
		"channel.previous": () => moveChannel(-1, "all"),
		"channel.next": () => moveChannel(1, "all"),
		"channel.previousUnread": () => moveChannel(-1, "unread"),
		"channel.nextUnread": () => moveChannel(1, "unread"),
		"channel.previousMention": () => moveChannel(-1, "mentions"),
		"channel.nextMention": () => moveChannel(1, "mentions"),
		"space.previous": () => moveSpace(-1),
		"space.next": () => moveSpace(1),
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || isCovered(stack.route())) return;

		const target = event.target;

		if (
			target instanceof Element &&
			target.closest("input,textarea,select,[contenteditable=true]")
		) {
			if (!target.closest("[data-composer]")) return;

			if (
				event.key.length === 1 &&
				!event.metaKey &&
				!event.ctrlKey &&
				!event.altKey
			) {
				return;
			}
		}

		if (document.querySelector(blocked)) return;

		// Keep held shortcuts claimed without restarting the rail animation.
		shortcuts.dispatch(event, actions, { allowRepeat: !rail.pendingSpace() });
	};

	window.addEventListener("keydown", onKeyDown);
	onCleanup(() => window.removeEventListener("keydown", onKeyDown));
};
