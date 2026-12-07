import { colibri } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import { createFakeSession, json } from "../testing/fake-session.js";
import { Transport } from "../transport.js";
import { Records } from "./records.js";

const SPACE = "at:space/did:plc:hq/social.colibri.beta.space.community/self";
const MESSAGE = "social.colibri.beta.message";

const setup = (mode: "native" | "polyfill") => {
	const fake = createFakeSession();

	fake.on(
		colibri.polyfill.getStatus.main.nsid,
		json({ mode, pdsSupportsSpaces: mode === "native" }),
	);

	fake.on("com.atproto.space.createRecord", json({ uri: "at://x", cid: "c" }));

	fake.on(
		colibri.polyfill.applyWrites.main.nsid,
		json({ results: [{ uri: "at://y", cid: "d" }] }),
	);

	const transport = new Transport({ session: fake.session, nodes: false });

	return { fake, records: new Records({ transport }) };
};

describe("Records", () => {
	it("writes to the PDS when it hosts the account's Spaces", async () => {
		const { fake, records } = setup("native");

		await expect(
			records.space.create(
				{ space: SPACE, collection: MESSAGE, rkey: "1" },
				{ text: "Pong" },
			),
		).resolves.toEqual({ uri: "at://x", cid: "c" });

		expect(fake.callsTo("com.atproto.space.createRecord")).toHaveLength(1);
		expect(records.host?.mode()).toBe("native");
	});

	it("writes through the AppView when it hosts the account's Spaces", async () => {
		const { fake, records } = setup("polyfill");

		await expect(
			records.space.create(
				{ space: SPACE, collection: MESSAGE, rkey: "1" },
				{ text: "Pong" },
			),
		).resolves.toEqual({ uri: "at://y", cid: "d" });

		expect(fake.callsTo("com.atproto.space.createRecord")).toEqual([]);
	});
});
