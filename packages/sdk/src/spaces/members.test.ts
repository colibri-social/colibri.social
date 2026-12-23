import { describe, expect, it } from "vitest";
import {
	createFakeSession,
	json,
	type RecordedCall,
	xrpcError,
} from "../testing/fake-session.js";
import { Transport } from "../transport.js";
import type { Did } from "../types.js";
import { Members } from "./members.js";

const NSID = "social.colibri.beta.community.listMembers";
const COMMUNITY = "did:plc:space" as Did;
const OTHER = "did:plc:other" as Did;

const setup = (reply: (call: RecordedCall) => Response) => {
	const fake = createFakeSession();

	fake.on(NSID, reply);

	const members = new Members(
		new Transport({ session: fake.session, nodes: false }),
	);

	const limits = () => {
		return fake.callsTo(NSID).map((call) => call.params.get("limit"));
	};

	return { fake, members, limits };
};

const upTo100 = (call: RecordedCall) => {
	return Number(call.params.get("limit")) > 100
		? xrpcError(400, "InvalidRequest", "limit is too big")
		: json({ members: [], cursor: "next" });
};

describe("Members.list", () => {
	it("asks for the requested page size", async () => {
		const { members, limits } = setup(() => json({ members: [] }));

		await members.list(COMMUNITY, { limit: 1_000 });
		expect(limits()).toEqual(["1000"]);
	});

	it("falls back to 100 and remembers it for the Space", async () => {
		const { fake, members, limits } = setup(upTo100);
		const page = await members.list(COMMUNITY, { limit: 1_000 });

		expect(page.cursor).toBe("next");
		await members.list(COMMUNITY, { limit: 1_000, cursor: page.cursor });
		expect(limits()).toEqual(["1000", "100", "100"]);
		expect(fake.callsTo(NSID)[2]?.params.get("cursor")).toBe("next");

		await members.list(OTHER, { limit: 1_000 });
		expect(limits().slice(3)).toEqual(["1000", "100"]);
	});

	it("passes other failures through without a second request", async () => {
		const { members, limits } = setup(() => xrpcError(403, "Forbidden"));

		await expect(
			members.list(COMMUNITY, { limit: 1_000 }),
		).rejects.toMatchObject({ code: "Forbidden" });

		expect(limits()).toEqual(["1000"]);
	});

	it("doesn't remember the fallback when the small page fails too", async () => {
		const { members, limits } = setup(() => xrpcError(400, "InvalidRequest"));

		await expect(members.list(COMMUNITY, { limit: 1_000 })).rejects.toThrow();
		await expect(members.list(COMMUNITY, { limit: 1_000 })).rejects.toThrow();
		expect(limits()).toEqual(["1000", "100", "1000", "100"]);
	});
});
