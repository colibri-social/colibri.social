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
	track: (urls: Iterable<string | null | undefined>) => void;
	expired: (url: string) => void;
	dispose: () => void;
};

export const isSignedMediaUrl = (url: string): boolean => {
	try {
		const params = new URL(url).searchParams;

		return params.has("exp") && params.has("sig");
	} catch {
		return false;
	}
};

export const earliestMediaExpiry = (
	urls: Iterable<string | null | undefined>,
): number | undefined => {
	let earliest: number | undefined;

	for (const url of urls) {
		const expiry = url ? expiresAt(url) : undefined;

		if (expiry === undefined) continue;
		if (earliest === undefined || expiry < earliest) earliest = expiry;
	}

	return earliest;
};

export const watchMediaExpiry = (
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

	const spaced = () => {
		return now() - lastRefresh >= MEDIA_REFRESH_MIN_GAP_MS;
	};

	const wake = () => {
		if (options.document?.visibilityState === "hidden") return;
		if (!due() || !spaced()) return;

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
		track: (urls) => {
			expiry = earliestMediaExpiry(urls);
			schedule();
		},
		expired: (url) => {
			const lapsed = expiresAt(url);

			if (lapsed === undefined || lapsed > now()) return;
			if (lapsed <= lastRefresh) return;
			if (spaced()) refresh();
		},
		dispose: () => {
			clearTimeout(timer);
			options.window?.removeEventListener("focus", wake);
			options.document?.removeEventListener("visibilitychange", wake);
		},
	};
};
