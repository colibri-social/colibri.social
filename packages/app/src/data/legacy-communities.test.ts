import type { Did, LegacyCommunityView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { visibleLegacyCommunities } from "./legacy-communities";

const legacy = (
	did: string,
	state: LegacyCommunityView["state"],
): LegacyCommunityView => {
	return {
		did: did as Did,
		name: did,
		viewerIsAdmin: false,
		owner: { did: "did:plc:owner" as Did },
		state,
	};
};

describe("visibleLegacyCommunities", () => {
	const list = [
		legacy("did:plc:waiting", "migratable"),
		legacy("did:plc:moving", "migrating"),
		legacy("did:plc:blocked", "blocked"),
	];

	it("shows every community when none were removed", () => {
		expect(visibleLegacyCommunities(list, [])).toEqual(list);
	});

	it("hides removed communities whatever their state", () => {
		const visible = visibleLegacyCommunities(list, [
			"did:plc:waiting",
			"did:plc:blocked",
		]);

		expect(visible.map((entry) => entry.did)).toEqual(["did:plc:moving"]);
	});

	it("ignores removed DIDs that aren't in the list", () => {
		expect(visibleLegacyCommunities(list, ["did:plc:gone"])).toEqual(list);
	});
});
