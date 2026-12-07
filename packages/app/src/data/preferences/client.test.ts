import { describe, expect, it } from "vitest";
import { DEFAULT_REMOTE_CONTROLS } from "../remote/source";
import { resolveClient } from "./client";

describe("resolveClient reduceMotion", () => {
	it("follows the device when nothing is stored", () => {
		expect(resolveClient({}, DEFAULT_REMOTE_CONTROLS).reduceMotion).toBe(
			"system",
		);
	});

	it("keeps a stored choice", () => {
		for (const choice of ["on", "off", "system"] as const) {
			const client = resolveClient(
				{ reduceMotion: choice },
				DEFAULT_REMOTE_CONTROLS,
			);

			expect(client.reduceMotion).toBe(choice);
		}
	});

	it("falls back to the device for an unknown value", () => {
		const client = resolveClient(
			{ reduceMotion: "sometimes" },
			DEFAULT_REMOTE_CONTROLS,
		);

		expect(client.reduceMotion).toBe("system");
	});
});
