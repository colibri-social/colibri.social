import type { CommunityView } from "@colibri-social/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	earliestMediaExpiry,
	MEDIA_REFRESH_LEAD_MS,
	MEDIA_REFRESH_MIN_GAP_MS,
	watchCommunityMediaExpiry,
} from "./community-media-expiry";

const START = 1_800_000_000_000;

const signed = (expMs: number) => {
	return `https://api.test/xrpc/social.colibri.beta.blob.get?cid=x&exp=${expMs / 1000}&sig=s`;
};

const community = (images: { picture?: string; banner?: string }) => {
	return { did: "did:plc:space", ...images } as unknown as CommunityView;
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
	it("picks the earliest exp across pictures and banners", () => {
		const views = [
			community({ picture: signed(START + 3_600_000) }),
			community({ banner: signed(START + 1_800_000) }),
			community({ banner: "https://cdn.test/plain.png" }),
		];

		expect(earliestMediaExpiry(views)).toBe(START + 1_800_000);
	});

	it("returns undefined without signed links", () => {
		expect(earliestMediaExpiry([community({})])).toBeUndefined();
		expect(earliestMediaExpiry(undefined)).toBeUndefined();
	});
});

describe("watchCommunityMediaExpiry", () => {
	it("refreshes ahead of the earliest expiry", () => {
		const refresh = vi.fn();
		const watch = watchCommunityMediaExpiry({ refresh });
		const expiry = START + 3_600_000;

		watch.track([community({ banner: signed(expiry) })]);
		vi.advanceTimersByTime(expiry - MEDIA_REFRESH_LEAD_MS - START - 1);
		expect(refresh).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(refresh).toHaveBeenCalledTimes(1);

		watch.dispose();
	});

	it("waits the minimum gap when the links already expired", () => {
		const refresh = vi.fn();
		const watch = watchCommunityMediaExpiry({ refresh });

		watch.track([community({ banner: signed(START - 60_000) })]);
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
		const watch = watchCommunityMediaExpiry({ refresh, window, document });

		watch.track([community({ banner: signed(START + 3_600_000) })]);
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
		const watch = watchCommunityMediaExpiry({ refresh, document });

		watch.track([community({ banner: signed(START - 60_000) })]);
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
		const watch = watchCommunityMediaExpiry({ refresh, window });

		watch.track([community({ banner: signed(START - 60_000) })]);
		watch.dispose();
		window.dispatchEvent(new Event("focus"));
		vi.runAllTimers();
		expect(refresh).not.toHaveBeenCalled();
	});
});
