import { describe, expect, it } from "vitest";
import { LARGE_SPACE_MEMBERS, levelOnJoin } from "./large-space-join";

describe("levelOnJoin", () => {
	it("keeps the default level at the threshold", () => {
		expect(
			levelOnJoin({
				memberCount: LARGE_SPACE_MEMBERS,
				quietLargeSpaces: true,
				ownLevel: undefined,
			}),
		).toBeUndefined();
	});

	it("picks mentions and replies above the threshold", () => {
		expect(
			levelOnJoin({
				memberCount: LARGE_SPACE_MEMBERS + 1,
				quietLargeSpaces: true,
				ownLevel: undefined,
			}),
		).toBe("mentionsAndReplies");
	});

	it("does nothing when the setting is off", () => {
		expect(
			levelOnJoin({
				memberCount: 500,
				quietLargeSpaces: false,
				ownLevel: undefined,
			}),
		).toBeUndefined();
	});

	it("keeps a level the viewer already picked for the Space", () => {
		expect(
			levelOnJoin({
				memberCount: 500,
				quietLargeSpaces: true,
				ownLevel: "all",
			}),
		).toBeUndefined();
	});

	it("does nothing when the member count is unknown", () => {
		expect(
			levelOnJoin({
				memberCount: undefined,
				quietLargeSpaces: true,
				ownLevel: undefined,
			}),
		).toBeUndefined();
	});
});
