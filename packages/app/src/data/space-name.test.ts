import { describe, expect, it } from "vitest";
import { spaceNameOf } from "./space-name";

describe("spaceNameOf", () => {
	it("keeps a Space's own name", () => {
		expect(spaceNameOf({ name: "Garden" })).toBe("Garden");
	});

	it("names a Space without a synced name", () => {
		expect(spaceNameOf({ name: "" })).toBe("This Space");
		expect(spaceNameOf({ name: "   " })).toBe("This Space");
		expect(spaceNameOf({})).toBe("This Space");
	});
});
