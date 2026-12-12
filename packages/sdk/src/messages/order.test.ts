import { describe, expect, it } from "vitest";
import type { MessageView } from "../types.js";
import { MessageIndex } from "./message-index.js";
import { byPlacement, placementOf } from "./order.js";

const CHANNEL = "at:space/did:plc:space/social.colibri.beta.channel.text/a";

const message = (rkey: string, placement?: string) => {
	return {
		rkey,
		channel: CHANNEL,
		...(placement ? { placement } : {}),
	} as unknown as MessageView;
};

describe("placementOf", () => {
	it("reads the placement and falls back to the record key", () => {
		expect(placementOf(message("3maaaaaaaaaa2", "3mbbbbbbbbbbb"))).toBe(
			"3mbbbbbbbbbbb",
		);

		expect(placementOf(message("3maaaaaaaaaa2"))).toBe("3maaaaaaaaaa2");
	});
});

describe("byPlacement", () => {
	it("sorts a reply with a skewed record key below its parent", () => {
		const parent = message("3n4aic7cdm2vv");
		const reply = message("3n4aib5qbiczk", "3n4aic7cdm2vw");

		expect([reply, parent].sort(byPlacement)).toEqual([parent, reply]);
	});
});

describe("MessageIndex", () => {
	it("reports the newest message in channel order", () => {
		const index = new MessageIndex();

		index.put(message("3mccccccccccc"));
		index.put(message("3m2222222222a", "3mddddddddddd"));
		index.put(message("3mbbbbbbbbbbb"));

		expect(index.latest(CHANNEL)).toBe("3m2222222222a");
	});
});
