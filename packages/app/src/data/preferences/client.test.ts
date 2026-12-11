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

describe("resolveClient time and date format", () => {
	it("follows the region when nothing is stored", () => {
		const client = resolveClient({}, DEFAULT_REMOTE_CONTROLS);

		expect(client.timeFormat).toBe("auto");
		expect(client.dateFormat).toBe("auto");
	});

	it("keeps a stored choice", () => {
		const client = resolveClient(
			{ timeFormat: "24h", dateFormat: "dayFirst" },
			DEFAULT_REMOTE_CONTROLS,
		);

		expect(client.timeFormat).toBe("24h");
		expect(client.dateFormat).toBe("dayFirst");
	});

	it("falls back to auto for an unknown value", () => {
		const client = resolveClient(
			{ timeFormat: "36h", dateFormat: "yearLast" },
			DEFAULT_REMOTE_CONTROLS,
		);

		expect(client.timeFormat).toBe("auto");
		expect(client.dateFormat).toBe("auto");
	});
});
