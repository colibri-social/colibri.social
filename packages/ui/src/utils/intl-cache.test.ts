import { describe, expect, it } from "vitest";
import { dateTimeFormat, relativeTimeFormat } from "./intl-cache";

describe("dateTimeFormat", () => {
	it("reuses one formatter per locale and options", () => {
		const first = dateTimeFormat("en-US", { timeStyle: "short" });

		expect(dateTimeFormat("en-US", { timeStyle: "short" })).toBe(first);
		expect(dateTimeFormat("de-DE", { timeStyle: "short" })).not.toBe(first);
		expect(dateTimeFormat("en-US", { dateStyle: "short" })).not.toBe(first);
	});

	it("formats like a fresh formatter", () => {
		const date = new Date(2026, 11, 2, 19, 25);
		const options: Intl.DateTimeFormatOptions = { dateStyle: "long" };

		expect(dateTimeFormat("en-US", options).format(date)).toBe(
			new Intl.DateTimeFormat("en-US", options).format(date),
		);
	});
});

describe("relativeTimeFormat", () => {
	it("reuses one formatter per locale and options", () => {
		const first = relativeTimeFormat("en-US", { numeric: "auto" });

		expect(relativeTimeFormat("en-US", { numeric: "auto" })).toBe(first);
		expect(first.format(-1, "day")).toBe("yesterday");
	});
});
