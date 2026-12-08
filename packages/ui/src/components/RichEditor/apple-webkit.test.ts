import { describe, expect, it } from "vitest";
import { isAppleWebKit } from "./apple-webkit";

const MAC_WEBVIEW =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const MAC_SAFARI =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

const MAC_CHROME =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ANDROID_WEBVIEW =
	"Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Mobile Safari/537.36";

const FIREFOX =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0";

describe("isAppleWebKit", () => {
	it("matches the macOS WKWebView and Safari", () => {
		expect(isAppleWebKit(MAC_WEBVIEW)).toBe(true);
		expect(isAppleWebKit(MAC_SAFARI)).toBe(true);
	});

	it("skips Chromium, Android WebView and Firefox", () => {
		expect(isAppleWebKit(MAC_CHROME)).toBe(false);
		expect(isAppleWebKit(ANDROID_WEBVIEW)).toBe(false);
		expect(isAppleWebKit(FIREFOX)).toBe(false);
	});

	it("is false without a user agent", () => {
		expect(isAppleWebKit("")).toBe(false);
	});
});
