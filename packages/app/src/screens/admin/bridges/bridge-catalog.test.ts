import { describe, expect, it } from "vitest";
import { historyLimit, platformName } from "./bridge-catalog";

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

describe("historyLimit", () => {
	const requestedAt = "2026-09-30T00:00:00.000Z";

	it("reads why the bridge cut an import to 7 days", () => {
		expect(
			historyLimit({
				requestedAt,
				from: "2026-09-23T00:00:00.000Z",
				limit: "members",
			}),
		).toEqual({ reason: "members", days: 7 });
	});

	it("reads why the bridge cut an import to 30 days", () => {
		expect(
			historyLimit({
				requestedAt,
				from: "2026-08-31T00:00:00.000Z",
				limit: "messages",
			}),
		).toEqual({ reason: "messages", days: 30 });
	});

	it("leaves an import without a reason alone", () => {
		expect(
			historyLimit({ requestedAt, from: "2026-09-23T00:00:00.000Z" }),
		).toBeUndefined();
	});

	it("ignores an unknown reason", () => {
		expect(
			historyLimit({
				requestedAt,
				from: "2026-09-23T00:00:00.000Z",
				limit: "size",
			}),
		).toBeUndefined();
	});

	it("ignores an import that has not reported its start yet", () => {
		expect(
			historyLimit({ requestedAt, from: requestedAt, limit: "messages" }),
		).toBeUndefined();
	});
});
