import type { CallOutputRoute } from "@colibri-social/ui";
import { describe, expect, it } from "vitest";
import { parseCallAudioRoutes } from "./call-audio-route";

const SPEAKER: CallOutputRoute = {
	id: "speaker",
	kind: "speaker",
	name: null,
	active: true,
};

describe("parseCallAudioRoutes", () => {
	it("keeps routes the native side describes", () => {
		const json = JSON.stringify([
			SPEAKER,
			{ id: "7", kind: "bluetooth", name: "Buds", active: false },
		]);

		expect(parseCallAudioRoutes(json)).toEqual([
			SPEAKER,
			{ id: "7", kind: "bluetooth", name: "Buds", active: false },
		]);
	});

	it("drops routes with an unknown kind and survives broken JSON", () => {
		const json = JSON.stringify([
			{ id: "x", kind: "hdmi", active: false },
			SPEAKER,
		]);

		expect(parseCallAudioRoutes(json)).toEqual([SPEAKER]);
		expect(parseCallAudioRoutes("{")).toEqual([]);
		expect(parseCallAudioRoutes('{"id":"speaker"}')).toEqual([]);
	});
});
