import { describe, expect, it } from "vitest";
import { historyLimited, platformName } from "./bridge-catalog";

describe("platformName", () => {
	it("uses the display name of known platforms", () => {
		expect(platformName("discord")).toBe("Discord");
		expect(platformName("irc")).toBe("IRC");
		expect(platformName("matrix")).toBe("Matrix");
		expect(platformName("slack")).toBe("Slack");
		expect(platformName("telegram")).toBe("Telegram");
		expect(platformName("xmpp")).toBe("XMPP");
		expect(platformName("XMPP")).toBe("XMPP");
	});

	it("capitalises unknown platforms", () => {
		expect(platformName("zulip")).toBe("Zulip");
		expect(platformName("")).toBe("another service");
	});
});

describe("historyLimited", () => {
	const requestedAt = "2026-09-30T00:00:00.000Z";
	const capped = "2026-09-23T00:00:00.000Z";

	it("flags a month import the bridge cut to 7 days", () => {
		const backfill = { requestedAt, since: "2026-08-31T00:00:00.000Z" };

		expect(historyLimited(backfill, { from: capped })).toBe(true);
	});

	it("flags an import of all history the bridge cut to 7 days", () => {
		expect(historyLimited({ requestedAt }, { from: capped })).toBe(true);
	});

	it("leaves a 7 day import alone", () => {
		expect(
			historyLimited({ requestedAt, since: capped }, { from: capped }),
		).toBe(false);
	});

	it("leaves imports that start where they were picked alone", () => {
		const since = "2026-08-31T00:00:00.000Z";

		expect(historyLimited({ requestedAt, since }, { from: since })).toBe(false);

		expect(
			historyLimited({ requestedAt }, { from: "2025-01-01T00:00:00.000Z" }),
		).toBe(false);
	});

	it("ignores an import that has not reported its start yet", () => {
		expect(historyLimited({ requestedAt }, { from: requestedAt })).toBe(false);
	});
});
