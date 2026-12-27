import { describe, expect, it, vi } from "vitest";
import { claimStateFor, supporterBadge, takeNotice } from "./claim-state";

const NOW = Date.parse("2026-12-24T00:00:00.000Z");
const CTS = "2026-12-01T00:00:00.000Z";
const DID = "did:plc:alice";

const label = (val: string, extra: { neg?: boolean; exp?: string } = {}) => {
	return { val, cts: CTS, ...extra };
};

describe("supporterBadge", () => {
	it("picks the highest supporter badge", () => {
		const badge = supporterBadge(
			[label("donator"), label("sponsor-twenty-five")],
			[],
			NOW,
		);

		expect(badge?.identifier).toBe("sponsor-twenty-five");
	});

	it("leaves out badges that can't be claimed", () => {
		expect(supporterBadge([label("team")], [], NOW)).toBeUndefined();
	});

	it("leaves out removed and expired badges", () => {
		const labels = [
			label("backer-five", { neg: true }),
			label("supporter-ten", { exp: "2026-12-10T00:00:00.000Z" }),
		];

		expect(supporterBadge(labels, [], NOW)).toBeUndefined();
	});
});

describe("claimStateFor", () => {
	it("falls back to the DID without a handle", () => {
		expect(claimStateFor({ did: DID, account: null })).toEqual({
			step: "unlinked",
			name: DID,
		});
	});

	it("keeps a linked account without a badge", () => {
		const state = claimStateFor({
			did: DID,
			handle: "alice.example",
			account: { account: "alice" },
		});

		expect(state).toEqual({
			step: "linked",
			name: "@alice.example",
			account: { account: "alice" },
			badge: undefined,
		});
	});
});

describe("takeNotice", () => {
	const at = (hash: string) => {
		return { hash, pathname: "/docs/users/account/badges", search: "" };
	};

	it("replaces the result in the URL with the section", () => {
		const replaceState = vi.fn();

		const notice = takeNotice(at("#oc=linked&account=alice"), {
			state: null,
			replaceState,
		});

		expect(notice?.tone).toBe("success");
		expect(notice?.text).toContain("@alice");

		expect(replaceState).toHaveBeenCalledWith(
			null,
			"",
			"/docs/users/account/badges#claim-your-badge",
		);
	});

	it("explains a failed attempt", () => {
		const notice = takeNotice(at("#oc=error&reason=GuestAccount"), {
			state: null,
			replaceState: vi.fn(),
		});

		expect(notice?.tone).toBe("error");
		expect(notice?.text).toContain("guest");
	});

	it("leaves heading links alone", () => {
		const replaceState = vi.fn();

		const notice = takeNotice(at("#claim-your-badge"), {
			state: null,
			replaceState,
		});

		expect(notice).toBeUndefined();
		expect(replaceState).not.toHaveBeenCalled();
	});
});
