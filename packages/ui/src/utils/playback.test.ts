import { describe, expect, it } from "vitest";
import { isStaticSource } from "./playback";

const BLUESKY_AVATAR =
	"https://cdn.bsky.app/img/avatar/plain/did:plc:colibri/bafkreiavatar";

describe("isStaticSource", () => {
	it("treats Bluesky CDN images as still in every format", () => {
		expect(isStaticSource(BLUESKY_AVATAR)).toBe(true);
		expect(isStaticSource(`${BLUESKY_AVATAR}@jpeg`)).toBe(true);
		expect(isStaticSource(`${BLUESKY_AVATAR}@webp`)).toBe(true);
	});

	it("leaves other sources open unless their format is still", () => {
		expect(isStaticSource("https://example.test/avatar.jpg")).toBe(true);
		expect(isStaticSource("https://example.test/avatar.gif")).toBe(false);
		expect(isStaticSource("https://example.test/avatar")).toBe(false);
		expect(isStaticSource(undefined)).toBe(false);
	});
});
