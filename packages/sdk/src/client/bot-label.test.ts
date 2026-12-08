import { describe, expect, it } from "vitest";
import { Records } from "../records/records.js";
import { createFakeSession, json, xrpcError } from "../testing/fake-session.js";
import { Transport } from "../transport.js";
import { markAsBot } from "./bot-label.js";

const GET = "com.atproto.repo.getRecord";
const PUT = "com.atproto.repo.putRecord";

const setup = () => {
	const fake = createFakeSession("did:plc:bot");

	fake.on(PUT, json({ uri: "at://did:plc:bot/x/self", cid: "bafy" }));

	const transport = new Transport({ session: fake.session, nodes: false });
	const records = new Records({ transport, host: false });

	return { fake, records };
};

const written = (fake: ReturnType<typeof setup>["fake"]) => {
	return (fake.callsTo(PUT)[0]?.body as { record: Record<string, unknown> })
		.record;
};

describe("markAsBot", () => {
	it("adds the bot label and keeps the rest of the profile", async () => {
		const { fake, records } = setup();

		fake.on(
			GET,
			json({
				value: {
					$type: "social.colibri.beta.actor.profile",
					displayName: "Ping Bot",
					labels: {
						$type: "com.atproto.label.defs#selfLabels",
						values: [{ val: "nsfw" }],
					},
				},
			}),
		);

		expect(await markAsBot(records)).toBe(true);

		expect(written(fake)).toEqual({
			$type: "social.colibri.beta.actor.profile",
			displayName: "Ping Bot",
			labels: {
				$type: "com.atproto.label.defs#selfLabels",
				values: [{ val: "nsfw" }, { val: "bot" }],
			},
		});
	});

	it("creates a profile that keeps following Bluesky when none exists", async () => {
		const { fake, records } = setup();

		fake.on(GET, xrpcError(400, "RecordNotFound"));

		await markAsBot(records);

		expect(written(fake)).toMatchObject({
			syncBluesky: true,
			labels: { values: [{ val: "bot" }] },
		});
	});

	it("leaves a profile that already carries the label alone", async () => {
		const { fake, records } = setup();

		fake.on(GET, json({ value: { labels: { values: [{ val: "bot" }] } } }));

		expect(await markAsBot(records)).toBe(false);
		expect(fake.callsTo(PUT)).toEqual([]);
	});
});
