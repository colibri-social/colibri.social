import type { CommunityView, SpaceRef } from "@colibri-social/sdk";
import { batch, createSignal, onCleanup } from "solid-js";
import { channelSlug, skeyOf, spaceKey } from "../../data/ids";
import type { DataStore } from "../../data/store";
import { openSettings } from "../../native/settings-shortcut";
import type { DesktopShell } from "./context";
import {
	type ConversationTarget,
	conversationIndex,
	conversationOrder,
	mainConversation,
	readableText,
} from "./conversation-order";
import { type DesktopRoute, isCovered } from "./desktop-route";

type Direction = -1 | 1;
type Filter = "all" | "unread" | "mentions";

const CHANNEL_SETTLE_MS = 350;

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
		cancelSwitch: () => void;
		pendingSpace: () => string | undefined;
		selectSpace: (target: Pick<CommunityView, "did">) => void;
	},
) => {
	// Preview rows without mounting their feeds or marking them read.
	const [pending, setPending] = createSignal<{
		origin: DesktopRoute;
		community: CommunityView;
		chat: ConversationTarget;
		threadRef?: SpaceRef;
	}>();

	// Let a quick modifier release finish the sidebar animation on this route.
	const [keyboardRoute, setKeyboardRoute] = createSignal<DesktopRoute>();
	let timer: number | undefined;

	const cancel = () => {
		window.clearTimeout(timer);
		timer = undefined;
		setPending(undefined);
	};

	const preview = () => {
		const target = pending();

		return target?.origin === stack.route() ? target : undefined;
	};

	const commit = () => {
		const target = preview();

		batch(() => {
			cancel();

			if (!target || document.querySelector(blocked)) return;

			const { origin, chat, community, threadRef } = target;
			// Permissions may have changed while the destination was highlighted.
			const channel = data.space(community).channelBySlug(chat.channel);

			if (!channel || !readableText(channel)) return;

			if (threadRef) {
				const thread = data.threads.find(threadRef);

				if (!thread || thread.viewer.canRead === false) return;
			}

			if (
				chat.space !== origin.root.space ||
				chat.kind === "thread" ||
				mainConversation(origin)?.kind === "thread" ||
				chat.channel !== origin.chat?.channel
			) {
				stack.navigator.push(chat);
				setKeyboardRoute(stack.route());
			}
		});
	};

	const moveSpace = (direction: Direction) => {
		cancel();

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
		const origin = stack.route();
		const chat = preview()?.chat ?? mainConversation(origin);
		const activeSpace = chat?.space ?? origin.root.space;
		const communities = data.communities.value() ?? [];
		const current = communities.find((item) => spaceKey(item) === activeSpace);

		if (!current) return;

		// Keep the current row as the starting point even if it is muted or already read.
		const scope = filter === "all" ? [current] : communities;

		const rows = scope.flatMap((community) =>
			conversationOrder(data, data.space(community), origin.pane),
		);

		const anchor = conversationIndex(rows, chat);

		const start = anchor < 0 && direction === -1 ? rows.length : anchor;

		for (let step = 1; step <= rows.length; step++) {
			const index = (start + direction * step + rows.length) % rows.length;

			if (index === anchor) break;

			const { space, channel, state } = rows[index];
			const key = spaceKey(space.community);

			if (!readableText(channel) || state?.thread.viewer.canRead === false) {
				continue;
			}

			if (filter !== "all") {
				const unread = state
					? { hasUnread: state.unread, mentions: state.mentions }
					: space.unread(channelSlug(channel));

				const muted =
					data.isMuted(channel.space) ||
					(!!state && data.isMuted(state.thread.space));

				if (data.spaceNotifications.isMuted(key)) continue;
				if (muted && (filter === "unread" || !unread.mentions)) continue;

				if (filter === "mentions" ? !unread.mentions : !unread.hasUnread) {
					continue;
				}
			}

			window.clearTimeout(timer);

			const destination = {
				space: key,
				channel: channelSlug(channel),
				channelType: channel.type,
			};

			rail.cancelSwitch();

			setPending({
				origin,
				community: space.community,
				threadRef: state?.thread.space,
				chat: state
					? {
							kind: "thread",
							...destination,
							thread: skeyOf(state.thread.space),
							presentation: "full",
						}
					: { kind: "chat", ...destination },
			});

			timer = window.setTimeout(commit, CHANNEL_SETTLE_MS);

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

	const onPointerDown = (event: PointerEvent) => {
		const target = preview();

		// Keep the destination row mounted until its click handler runs.
		if (
			target &&
			target.chat.space !== target.origin.root.space &&
			event.target instanceof Element &&
			event.target.closest("[data-spaces-desktop]")
		) {
			window.clearTimeout(timer);
			timer = undefined;

			return;
		}

		cancel();
	};

	const onPointerUp = () => {
		if (pending() && timer === undefined) timer = window.setTimeout(cancel, 0);
	};

	const onKeyUp = (event: KeyboardEvent) => {
		if (
			timer !== undefined &&
			!event.altKey &&
			!event.ctrlKey &&
			!event.metaKey &&
			!event.shiftKey
		) {
			commit();
		}
	};

	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("pointerdown", onPointerDown, true);
	window.addEventListener("pointerup", onPointerUp, true);
	window.addEventListener("pointercancel", cancel, true);
	window.addEventListener("blur", cancel);

	onCleanup(() => {
		cancel();
		window.removeEventListener("keydown", onKeyDown);
		window.removeEventListener("keyup", onKeyUp);
		window.removeEventListener("pointerdown", onPointerDown, true);
		window.removeEventListener("pointerup", onPointerUp, true);
		window.removeEventListener("pointercancel", cancel, true);
		window.removeEventListener("blur", cancel);
	});

	return {
		preview,
		keyboardSelection: () => !!preview() || stack.route() === keyboardRoute(),
	};
};
