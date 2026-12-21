import { describe, expect, it } from "vitest";
import { buildLocaleTag } from "./locale-tag";

describe("buildLocaleTag", () => {
	it("uses English with the system region", () => {
		expect(buildLocaleTag("sv-SE")).toBe("en-SE");
		expect(buildLocaleTag("sv")).toBe("en-SE");
		expect(buildLocaleTag("en-US")).toBe("en-US");
	});

	it("appends the hour cycle from the system setting", () => {
		expect(buildLocaleTag("en-US", false)).toBe("en-US-u-hc-h23");
		expect(buildLocaleTag("de-DE", true)).toBe("en-DE-u-hc-h12");
	});

	it("keeps the region clock when English has no data for the region", () => {
		expect(buildLocaleTag("pt-BR")).toBe("en-u-hc-h23");
		expect(buildLocaleTag("ru-RU")).toBe("en-u-hc-h23");
		expect(buildLocaleTag("ko-KR")).toBe("en-u-hc-h12");
		expect(buildLocaleTag("ru-RU", true)).toBe("en-u-hc-h12");
	});

	it("replaces an existing hour cycle", () => {
		expect(buildLocaleTag("en-US-u-hc-h12", false)).toBe("en-US-u-hc-h23");
		expect(buildLocaleTag("en-US-u-hc-h12", null)).toBe("en-US");
	});

	it("keeps other unicode extensions", () => {
		expect(buildLocaleTag("de-DE-u-nu-latn", true)).toBe(
			"en-DE-u-hc-h12-nu-latn",
		);
	});

	it("falls back when the system locale is missing or invalid", () => {
		expect(buildLocaleTag(undefined, true, "nl-NL")).toBe("en-NL-u-hc-h12");

		expect(buildLocaleTag("not a locale", false, "nl-NL")).toBe(
			"en-NL-u-hc-h23",
		);

		expect(buildLocaleTag(undefined, undefined, "")).toBe("en-GB");
	});
});
