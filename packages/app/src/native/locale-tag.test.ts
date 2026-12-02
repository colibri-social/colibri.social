import { describe, expect, it } from "vitest";
import { buildLocaleTag } from "./locale-tag";

describe("buildLocaleTag", () => {
	it("appends the hour cycle from the system setting", () => {
		expect(buildLocaleTag("en-US", false)).toBe("en-US-u-hc-h23");
		expect(buildLocaleTag("de-DE", true)).toBe("de-DE-u-hc-h12");
	});

	it("keeps the locale default when the cycle is unknown", () => {
		expect(buildLocaleTag("fr-CA", null)).toBe("fr-CA");
		expect(buildLocaleTag("fr-CA")).toBe("fr-CA");
	});

	it("replaces an existing hour cycle", () => {
		expect(buildLocaleTag("en-US-u-hc-h12", false)).toBe("en-US-u-hc-h23");
		expect(buildLocaleTag("en-US-u-hc-h12", null)).toBe("en-US");
	});

	it("keeps other unicode extensions", () => {
		expect(buildLocaleTag("ar-EG-u-nu-latn", true)).toBe(
			"ar-EG-u-hc-h12-nu-latn",
		);
	});

	it("falls back when the system locale is missing or invalid", () => {
		expect(buildLocaleTag(undefined, true, "nl-NL")).toBe("nl-NL-u-hc-h12");

		expect(buildLocaleTag("not a locale", false, "nl-NL")).toBe(
			"nl-NL-u-hc-h23",
		);

		expect(buildLocaleTag(undefined, undefined, "")).toBe("en-GB");
	});
});
