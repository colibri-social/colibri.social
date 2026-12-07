import type { CommunityView } from "@colibri-social/sdk";
import { expiresAt } from "./media-link";

export const MEDIA_REFRESH_LEAD_MS = 5 * 60_000;
export const MEDIA_REFRESH_MIN_GAP_MS = 30_000;

type MediaExpiryTarget = Pick<
	EventTarget,
	"addEventListener" | "removeEventListener"
>;

type MediaExpiryVisibility = {
	visibilityState: DocumentVisibilityState;
};

export type MediaExpiryWatchOptions = {
	refresh: () => void;
	now?: () => number;
	window?: MediaExpiryTarget;
	document?: MediaExpiryTarget & MediaExpiryVisibility;
};

export type MediaExpiryWatch = {
	track: (views: readonly CommunityView[] | undefined) => void;
	dispose: () => void;
};

export const earliestMediaExpiry = (
	views: readonly CommunityView[] | undefined,
): number | undefined => {
	let earliest: number | undefined;

	for (const view of views ?? []) {
		for (const url of [view.picture, view.banner]) {
			const expiry = url ? expiresAt(url) : undefined;

			if (expiry === undefined) continue;
			if (earliest === undefined || expiry < earliest) earliest = expiry;
		}
	}

	return earliest;
};

export const watchCommunityMediaExpiry = (
	options: MediaExpiryWatchOptions,
): MediaExpiryWatch => {
	const now = options.now ?? Date.now;
	let expiry: number | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastRefresh = Number.NEGATIVE_INFINITY;

	const refresh = () => {
		lastRefresh = now();
		options.refresh();
	};

	const due = () => {
		return expiry !== undefined && now() >= expiry - MEDIA_REFRESH_LEAD_MS;
	};

	const wake = () => {
		if (options.document?.visibilityState === "hidden") return;
		if (!due() || now() - lastRefresh < MEDIA_REFRESH_MIN_GAP_MS) return;

		refresh();
	};

	const schedule = () => {
		clearTimeout(timer);
		timer = undefined;

		if (expiry === undefined) return;

		const delay = Math.max(
			expiry - MEDIA_REFRESH_LEAD_MS - now(),
			MEDIA_REFRESH_MIN_GAP_MS,
		);

		timer = setTimeout(refresh, delay);
	};

	options.window?.addEventListener("focus", wake);
	options.document?.addEventListener("visibilitychange", wake);

	return {
		track: (views) => {
			expiry = earliestMediaExpiry(views);
			schedule();
		},
		dispose: () => {
			clearTimeout(timer);
			options.window?.removeEventListener("focus", wake);
			options.document?.removeEventListener("visibilitychange", wake);
		},
	};
};
