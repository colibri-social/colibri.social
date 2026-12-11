import { describe, expect, it } from "vitest";
import { setSystemLocale, setTimeDatePreference, systemLocale } from "./locale";
import {
	formatMessageTime,
	formatShortDate,
	formatShortDateTime,
	formatShortTime,
} from "./time";

const plain = (value: string) => {
	return value.replace(/[  ]/g, " ");
};

const NOW = new Date(2026, 9, 14, 9, 41);

const format = (value: Date, now: Date = NOW, locale = "en-US") => {
	return plain(formatMessageTime(value, now, locale));
};

describe("formatShortTime", () => {
	it("follows the locale's short time style", () => {
		const value = new Date(2026, 9, 14, 9, 41);

		expect(plain(formatShortTime(value, "en-US"))).toBe("9:41 AM");
		expect(formatShortTime(value, "de-DE")).toBe("09:41");
	});

	it("follows an hour cycle set on the locale", () => {
		const value = new Date(2026, 9, 14, 21, 5);

		expect(plain(formatShortTime(value, "de-DE-u-hc-h12"))).toMatch(/^9:05/);
		expect(formatShortTime(value, "en-US-u-hc-h23")).toBe("21:05");
	});

	it("falls back to the system locale", () => {
		const value = new Date(2026, 9, 14, 21, 5);

		setSystemLocale("en-GB-u-hc-h12");

		expect(plain(formatShortTime(value))).toBe("9:05 pm");

		setSystemLocale(undefined);
	});
});

describe("formatMessageTime", () => {
	it("shows only the time for messages sent today", () => {
		expect(format(new Date(2026, 9, 14, 8, 5))).toBe("8:05 AM");
		expect(format(new Date(2026, 9, 14, 8, 5), NOW, "de-DE")).toBe("08:05");
	});

	it("prefixes yesterday's messages", () => {
		expect(format(new Date(2026, 9, 13, 22, 15))).toBe("Yesterday at 10:15 PM");

		expect(format(new Date(2026, 9, 13, 22, 15), NOW, "de-DE")).toBe(
			"Yesterday at 22:15",
		);
	});

	it("uses the locale's short date and time for older messages", () => {
		const value = new Date(2026, 9, 12, 9, 41);

		expect(format(value)).toBe("10/12/26, 9:41 AM");
		expect(format(value, NOW, "de-DE")).toBe("12.10.26, 09:41");
	});

	it("includes the year for messages from earlier years", () => {
		expect(format(new Date(2025, 2, 3, 18, 30), NOW, "de-DE")).toBe(
			"03.03.25, 18:30",
		);
	});

	it("treats midnight as the start of the new day", () => {
		const midnight = new Date(2026, 9, 14, 0, 0);

		expect(format(midnight)).toBe("12:00 AM");
		expect(format(new Date(2026, 9, 13, 23, 59))).toBe("Yesterday at 11:59 PM");
	});

	it("rolls over when the reference time crosses midnight", () => {
		const message = new Date(2026, 9, 13, 23, 59);

		expect(format(message, new Date(2026, 9, 13, 23, 59, 59))).toBe("11:59 PM");

		expect(format(message, new Date(2026, 9, 14, 0, 0))).toBe(
			"Yesterday at 11:59 PM",
		);

		expect(format(message, new Date(2026, 9, 15, 0, 0))).toBe(
			"10/13/26, 11:59 PM",
		);
	});

	it("keeps the yesterday boundary at 00:00 two days back", () => {
		expect(format(new Date(2026, 9, 13, 0, 0))).toBe("Yesterday at 12:00 AM");
		expect(format(new Date(2026, 9, 12, 23, 59))).toBe("10/12/26, 11:59 PM");
	});

	it("counts calendar days across a daylight saving change", () => {
		const now = new Date(2026, 2, 30, 0, 30);

		expect(format(new Date(2026, 2, 29, 23, 30), now)).toBe(
			"Yesterday at 11:30 PM",
		);

		expect(format(new Date(2026, 2, 28, 23, 30), now)).toBe(
			"3/28/26, 11:30 PM",
		);
	});

	it("shows the full date for messages dated after today", () => {
		expect(format(new Date(2026, 9, 15, 9, 0))).toBe("10/15/26, 9:00 AM");
	});

	it("returns an empty string for invalid input", () => {
		expect(formatMessageTime("nope", NOW, "en-US")).toBe("");
	});
});

describe("formatShortDate", () => {
	const value = new Date(2026, 10, 24, 14, 30);

	it("follows the locale's short date style on auto", () => {
		expect(formatShortDate(value, "en-US", "auto")).toBe("11/24/26");
		expect(formatShortDate(value, "de-DE", "auto")).toBe("24.11.26");
	});

	it("orders the fields for each fixed format", () => {
		expect(formatShortDate(value, "de-DE", "iso")).toBe("2026-11-24");
		expect(formatShortDate(value, "en-US", "dayFirst")).toBe("24/11/2026");
		expect(formatShortDate(value, "de-DE", "monthFirst")).toBe("11/24/2026");
	});

	it("keeps the locale's digits", () => {
		expect(formatShortDate(value, "ar-EG", "iso")).toBe("٢٠٢٦-١١-٢٤");
	});
});

describe("formatShortDateTime", () => {
	it("joins the date and the short time", () => {
		const value = new Date(2026, 10, 24, 14, 30);

		expect(formatShortDateTime(value, "en-US-u-hc-h23", "iso")).toBe(
			"2026-11-24 14:30",
		);

		expect(plain(formatShortDateTime(value, "en-US", "auto"))).toBe(
			"11/24/26, 2:30 PM",
		);
	});
});

describe("time and date preference", () => {
	it("overrides the hour cycle and date order of the system locale", () => {
		setSystemLocale("en-US");
		setTimeDatePreference({ timeFormat: "24h", dateFormat: "dayFirst" });

		expect(systemLocale()).toBe("en-US-u-hc-h23");

		expect(format(new Date(2026, 9, 12, 21, 5), NOW, systemLocale())).toBe(
			"12/10/2026 21:05",
		);

		setTimeDatePreference({ timeFormat: "12h", dateFormat: "auto" });

		expect(systemLocale()).toBe("en-US-u-hc-h12");

		setTimeDatePreference({ timeFormat: "auto", dateFormat: "auto" });

		expect(systemLocale()).toBe("en-US");

		setSystemLocale(undefined);
	});
});
