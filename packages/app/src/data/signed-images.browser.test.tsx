import { afterEach, describe, expect, it, vi } from "vitest";
import { MEDIA_REFRESH_LEAD_MS } from "./media-expiry";
import { watchSignedImages } from "./signed-images";

const NOW = 1_800_000_000_000;

const signed = (expMs: number) => {
	return `https://api.test/xrpc/social.colibri.beta.blob.get?cid=x&exp=${expMs / 1000}&sig=s`;
};

const mounted: HTMLElement[] = [];

const image = (src: string) => {
	const element = document.createElement("img");

	Object.defineProperty(element, "currentSrc", {
		value: src,
		configurable: true,
	});

	document.body.append(element);
	mounted.push(element);

	return element;
};

const settle = () => {
	return new Promise<void>((resolve) => queueMicrotask(resolve));
};

afterEach(() => {
	for (const element of mounted.splice(0)) element.remove();
});

describe("watchSignedImages", () => {
	it("reports signed images that loaded and are still on the page", async () => {
		const onChange = vi.fn();

		const watch = watchSignedImages({
			target: document,
			onChange,
			onExpired: vi.fn(),
			now: () => NOW,
		});

		const kept = image(signed(NOW + 3_600_000));
		const removed = image(signed(NOW + 1_800_000));
		const plain = image("https://cdn.test/plain.png");

		for (const element of [kept, removed, plain]) {
			element.dispatchEvent(new Event("load"));
		}

		await settle();

		expect(onChange).toHaveBeenLastCalledWith([
			signed(NOW + 3_600_000),
			signed(NOW + 1_800_000),
		]);

		removed.remove();
		image(signed(NOW + 7_200_000)).dispatchEvent(new Event("load"));
		await settle();

		expect(onChange).toHaveBeenLastCalledWith([
			signed(NOW + 3_600_000),
			signed(NOW + 7_200_000),
		]);

		watch.dispose();
	});

	it("leaves out links inside the refresh lead", async () => {
		const onChange = vi.fn();

		const watch = watchSignedImages({
			target: document,
			onChange,
			onExpired: vi.fn(),
			now: () => NOW,
		});

		image(signed(NOW + MEDIA_REFRESH_LEAD_MS)).dispatchEvent(new Event("load"));

		await settle();
		expect(onChange).toHaveBeenLastCalledWith([]);

		watch.dispose();
	});

	it("passes failed signed images on", () => {
		const onExpired = vi.fn();

		const watch = watchSignedImages({
			target: document,
			onChange: vi.fn(),
			onExpired,
		});

		image(signed(NOW)).dispatchEvent(new Event("error"));
		image("https://cdn.test/plain.png").dispatchEvent(new Event("error"));
		expect(onExpired).toHaveBeenCalledExactlyOnceWith(signed(NOW));

		watch.dispose();
		image(signed(NOW)).dispatchEvent(new Event("error"));
		expect(onExpired).toHaveBeenCalledTimes(1);
	});
});
