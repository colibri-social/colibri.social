import { describe, expect, it } from "vitest";
import {
	DEFAULT_INVITE_SETTINGS,
	inviteJoinMode,
	inviteRequestFrom,
	inviteSettingsFor,
} from "./invite-settings";

const now = new Date("2026-10-08T12:00:00.000Z");

describe("inviteRequestFrom", () => {
	it("leaves both fields out for a link that never expires and has no limit", () => {
		expect(
			inviteRequestFrom({ expiry: "never", maxUses: "unlimited" }, now),
		).toEqual({});
	});

	it("turns the expiry into an absolute datetime", () => {
		expect(
			inviteRequestFrom({ expiry: "30m", maxUses: "unlimited" }, now),
		).toEqual({
			expiresAt: "2026-10-08T12:30:00.000Z",
		});

		expect(
			inviteRequestFrom({ expiry: "7d", maxUses: "unlimited" }, now),
		).toEqual({
			expiresAt: "2026-10-15T12:00:00.000Z",
		});
	});

	it("sends max uses as a number", () => {
		expect(inviteRequestFrom({ expiry: "never", maxUses: "25" }, now)).toEqual({
			maxUses: 25,
		});
	});

	it("sends skipApproval only when it is on", () => {
		expect(
			inviteRequestFrom(
				{ expiry: "never", maxUses: "unlimited", skipApproval: true },
				now,
			),
		).toEqual({ skipApproval: true });

		expect(
			inviteRequestFrom(
				{ expiry: "never", maxUses: "unlimited", skipApproval: false },
				now,
			),
		).toEqual({});
	});
});

describe("inviteSettingsFor", () => {
	it("turns skipApproval on for a creator who may skip approval", () => {
		expect(inviteSettingsFor(true)).toEqual({
			...DEFAULT_INVITE_SETTINGS,
			skipApproval: true,
		});
	});

	it("keeps the defaults otherwise", () => {
		expect(inviteSettingsFor(false)).toEqual(DEFAULT_INVITE_SETTINGS);
	});
});

describe("inviteJoinMode", () => {
	it("asks for approval only when the Space requires it and the link doesn't skip it", () => {
		expect(inviteJoinMode(true, false)).toBe("approval");
		expect(inviteJoinMode(true, undefined)).toBe("approval");
		expect(inviteJoinMode(true, true)).toBe("open");
		expect(inviteJoinMode(false, false)).toBe("open");
		expect(inviteJoinMode(undefined, true)).toBe("open");
	});
});
