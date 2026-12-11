import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	earliestMediaExpiry,
	isSignedMediaUrl,
	MEDIA_REFRESH_LEAD_MS,
	MEDIA_REFRESH_MIN_GAP_MS,
	watchMediaExpiry,
} from "./media-expiry";

const START = 1_800_000_000_000;

const signed = (expMs: number) => {
	return `https://api.test/xrpc/social.colibri.beta.blob.get?cid=x&exp=${expMs / 1000}&sig=s`;
};

const visibleDocument = () => {
	const target = new EventTarget();

	return Object.assign(target, {
		visibilityState: "visible" as DocumentVisibilityState,
	});
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("earliestMediaExpiry", () => {
	it("picks the earliest exp across links", () => {
		const urls = [
			signed(START + 3_600_000),
			signed(START + 1_800_000),
			"https://cdn.test/plain.png",
			undefined,
		];

		expect(earliestMediaExpiry(urls)).toBe(START + 1_800_000);
	});

	it("returns undefined without signed links", () => {
		expect(earliestMediaExpiry([null, undefined])).toBeUndefined();
		expect(earliestMediaExpiry([])).toBeUndefined();
	});
});

describe("isSignedMediaUrl", () => {
	it("needs both exp and sig", () => {
		expect(isSignedMediaUrl(signed(START))).toBe(true);
		expect(isSignedMediaUrl("https://api.test/blob?exp=1")).toBe(false);
		expect(isSignedMediaUrl("not a url")).toBe(false);
	});
});

describe("watchMediaExpiry", () => {
	it("refreshes ahead of the earliest expiry", () => {
		const refresh = vi.fn();
		const watch = watchMediaExpiry({ refresh });
		const expiry = START + 3_600_000;

		watch.track([signed(expiry)]);
		vi.advanceTimersByTime(expiry - MEDIA_REFRESH_LEAD_MS - START - 1);
		expect(refresh).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("waits the minimum gap when the links already expired", () => {
		const refresh = vi.fn();
		const watch = watchMediaExpiry({ refresh });

		watch.track([signed(START - 60_000)]);
		vi.advanceTimersByTime(MEDIA_REFRESH_MIN_GAP_MS - 1);
		expect(refresh).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("refreshes on focus once the links are due", () => {
		const refresh = vi.fn();
		const window = new EventTarget();
		const document = visibleDocument();
		const watch = watchMediaExpiry({ refresh, window, document });

		watch.track([signed(START + 3_600_000)]);
		window.dispatchEvent(new Event("focus"));
		expect(refresh).not.toHaveBeenCalled();

		vi.setSystemTime(START + 3_600_000);
		window.dispatchEvent(new Event("focus"));
		document.dispatchEvent(new Event("visibilitychange"));
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("ignores visibility changes while hidden", () => {
		const refresh = vi.fn();
		const document = visibleDocument();
		const watch = watchMediaExpiry({ refresh, document });

		watch.track([signed(START - 60_000)]);
		document.visibilityState = "hidden";
		document.dispatchEvent(new Event("visibilitychange"));
		expect(refresh).not.toHaveBeenCalled();

		document.visibilityState = "visible";
		document.dispatchEvent(new Event("visibilitychange"));
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("stops listening after dispose", () => {
		const refresh = vi.fn();
		const window = new EventTarget();
		const watch = watchMediaExpiry({ refresh, window });

		watch.track([signed(START - 60_000)]);
		watch.dispose();
		window.dispatchEvent(new Event("focus"));
		vi.runAllTimers();
		expect(refresh).not.toHaveBeenCalled();
	});

	it("refreshes once for a link that expired after the last refresh", () => {
		const refresh = vi.fn();
		const watch = watchMediaExpiry({ refresh });
		const lapsed = signed(START - 60_000);

		watch.expired(lapsed);
		expect(refresh).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(MEDIA_REFRESH_MIN_GAP_MS);
		watch.expired(lapsed);
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("ignores failures of links that are still valid", () => {
		const refresh = vi.fn();
		const watch = watchMediaExpiry({ refresh });

		watch.expired(signed(START + 60_000));
		watch.expired("https://cdn.test/plain.png");
		expect(refresh).not.toHaveBeenCalled();

		watch.dispose();
	});
});
