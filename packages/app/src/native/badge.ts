import type { NotificationView } from "@colibri-social/sdk";
import { appActive } from "@colibri-social/ui";
import { createEffect, createRoot } from "solid-js";
import { isUnreadPing, spaceNotificationPrefs } from "../data/notifications";
import { currentReleasePlatform } from "../data/release-notes";
import type { DataStore } from "../data/store";
import { resolveChromeMode } from "../shell/desktop/window-chrome";
import { setTaskbarBadge } from "./taskbar-badge";

const BADGE_DELAY_MS = 250;

export const badgeCount = (
	items: readonly NotificationView[],
	isSpaceMuted: (space: string) => boolean,
): number => {
	return items.filter(
		(view) => isUnreadPing(view) && !isSpaceMuted(view.community),
	).length;
};

const setPlatformBadge = async (count: number): Promise<void> => {
	const mode = resolveChromeMode();

	if (
		currentReleasePlatform() === "ios" ||
		mode === "macos" ||
		mode === "linux"
	) {
		const { getCurrentWindow } = await import("@tauri-apps/api/window");

		await getCurrentWindow().setBadgeCount(count > 0 ? count : undefined);

		return;
	}

	if (mode === "windows") {
		await setTaskbarBadge(count);

		return;
	}

	if (mode !== "none" || "__TAURI_INTERNALS__" in window) return;

	if (count > 0 && navigator.setAppBadge) await navigator.setAppBadge(count);
	else if (navigator.clearAppBadge) await navigator.clearAppBadge();
};

export const installBadge = (
	store: Pick<DataStore, "notifications"> & object,
	options: {
		set?: (count: number) => Promise<void>;
		delayMs?: number;
	} = {},
): (() => void) => {
	const set = options.set ?? setPlatformBadge;
	const delay = options.delayMs ?? BADGE_DELAY_MS;
	const prefs = spaceNotificationPrefs(store);
	let applied: number | undefined;
	let wasActive = false;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const apply = (count: number) => {
		if (count === applied) return;

		applied = count;
		void set(count).catch(() => undefined);
	};

	const dispose = createRoot((dispose) => {
		createEffect(() => {
			const active = appActive();
			const count = badgeCount(store.notifications.items(), prefs.isMuted);

			if (active && !wasActive) applied = undefined;

			wasActive = active;

			clearTimeout(timer);
			timer = setTimeout(() => apply(count), delay);
		});

		return dispose;
	});

	return () => {
		dispose();
		clearTimeout(timer);
		applied = undefined;
		apply(0);
	};
};
