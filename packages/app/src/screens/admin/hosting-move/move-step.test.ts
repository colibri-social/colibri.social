import { describe, expect, it } from "vitest";
import type { HostingView } from "../../../data/hosting";
import { moveStepOf } from "./move-step";

const NOW = Date.parse("2026-12-07T12:00:00Z");

const hosting = (overrides: Partial<HostingView> = {}): HostingView => {
	return {
		kind: "colibri",
		account: "space.example.com",
		server: "https://pds.colibri.social",
		needsSignIn: false,
		...overrides,
	};
};

describe("move step", () => {
	it("finishes once the Space runs on its own server", () => {
		const moved = hosting({
			kind: "own",
			server: "https://pds.example.com",
		});

		expect(moveStepOf(moved, 4, NOW)).toBe("done");
		expect(moveStepOf(moved, 5, NOW)).toBe("done");
		expect(moveStepOf(moved, 1, NOW)).toBe("done");
	});

	it("asks for a sign-in after the account moved", () => {
		const moved = hosting({ kind: "own", needsSignIn: true });

		expect(moveStepOf(moved, 1, NOW)).toBe(4);
		expect(moveStepOf(moved, 3, NOW)).toBe(4);
		expect(moveStepOf(moved, "done", NOW)).toBe("done");
	});

	it("resumes an open hand-over on the PDS MOOver step", () => {
		const open = hosting({
			handOverExpiresAt: new Date(NOW + 60_000).toISOString(),
		});

		expect(moveStepOf(open, 1, NOW)).toBe(3);
		expect(moveStepOf(open, 2, NOW)).toBe(3);
		expect(moveStepOf(open, 4, NOW)).toBe(4);
	});

	it("keeps the local step otherwise", () => {
		const expired = hosting({
			handOverExpiresAt: new Date(NOW - 60_000).toISOString(),
		});

		expect(moveStepOf(expired, 2, NOW)).toBe(2);
		expect(moveStepOf(hosting(), 1, NOW)).toBe(1);
		expect(moveStepOf(undefined, 2, NOW)).toBe(2);
	});
});
