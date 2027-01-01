import { describe, expect, it } from "vitest";
import { isChromium } from "./browser";

const CHROME_DESKTOP =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const EDGE_WINDOWS =
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

const SAFARI_MACOS =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15";

const TAURI_MACOS =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const FIREFOX =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("isChromium", () => {
	it("trusts the brands the browser reports", () => {
		expect(
			isChromium(SAFARI_MACOS, {
				brands: [{ brand: "Google Chrome" }, { brand: "Chromium" }],
			}),
		).toBe(true);

		expect(isChromium(CHROME_DESKTOP, { brands: [{ brand: "Firefox" }] })).toBe(
			false,
		);
	});

	it("recognises Chromium browsers by their user agent", () => {
		expect(isChromium(CHROME_DESKTOP, {})).toBe(true);
		expect(isChromium(EDGE_WINDOWS, {})).toBe(true);
	});

	it("rejects other engines", () => {
		expect(isChromium(SAFARI_MACOS, {})).toBe(false);
		expect(isChromium(TAURI_MACOS, {})).toBe(false);
		expect(isChromium(FIREFOX, {})).toBe(false);
	});

	it("ignores the product token of the native app", () => {
		expect(isChromium(`${EDGE_WINDOWS} Colibri/0.8.0`, {})).toBe(true);
		expect(isChromium(`${TAURI_MACOS} Colibri/0.8.0`, {})).toBe(false);
	});

	it("is false with an empty user agent", () => {
		expect(isChromium("", {})).toBe(false);
	});
});
