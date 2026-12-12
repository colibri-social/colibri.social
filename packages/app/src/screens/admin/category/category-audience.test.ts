import { describe, expect, it } from "vitest";
import { audienceWithCreator } from "./category-audience";

const CREATOR = "did:plc:creator";

describe("audienceWithCreator", () => {
	it("keeps an empty audience to the creator alone", () => {
		const audience = audienceWithCreator(
			{ roles: [], members: [] },
			CREATOR,
			() => false,
		);

		expect(audience).toEqual({ roles: [], members: [CREATOR] });
	});

	it("adds the creator when the picked audience hides it from them", () => {
		const audience = audienceWithCreator(
			{ roles: ["mods"], members: ["did:plc:other"] },
			CREATOR,
			() => false,
		);

		expect(audience).toEqual({
			roles: ["mods"],
			members: ["did:plc:other", CREATOR],
		});
	});

	it("leaves an audience alone when the creator can see the result", () => {
		const picked = { roles: ["mods"], members: [] };

		expect(audienceWithCreator(picked, CREATOR, () => true)).toBe(picked);
	});
});
