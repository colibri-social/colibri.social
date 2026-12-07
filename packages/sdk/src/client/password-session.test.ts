import { describe, expect, it } from "vitest";
import { MemoryStore } from "../store.js";
import { json } from "../testing/fake-session.js";
import { passwordAgent } from "./password-session.js";

const DID = "did:plc:bot";
const PDS = "https://pds.example.com";
const KEY = "colibri.session.v1:bot.example.com";

const session = {
	did: DID,
	handle: "bot.example.com",
	accessJwt: "access",
	refreshJwt: "refresh",
	active: true,
};

const fakePds = () => {
	const calls: string[] = [];

	const request = (async (input: string | URL | Request) => {
		const url = new URL(input instanceof Request ? input.url : String(input));

		calls.push(url.pathname);

		if (url.pathname.endsWith("createSession")) return json(session);
		if (url.pathname.endsWith("refreshSession")) return json(session);

		return json({ error: "MethodNotImplemented" }, 501);
	}) as typeof fetch;

	return { calls, request };
};

describe("passwordAgent", () => {
	it("signs in and stores the session", async () => {
		const store = new MemoryStore();
		const pds = fakePds();

		const agent = await passwordAgent({
			identifier: "@Bot.Example.com",
			password: "app-password",
			service: PDS,
			store,
			fetch: pds.request,
		});

		expect(agent.did).toBe(DID);
		expect(pds.calls).toContain("/xrpc/com.atproto.server.createSession");

		expect(JSON.parse(store.get(KEY) ?? "{}")).toMatchObject({
			service: PDS,
			session: { did: DID, refreshJwt: "refresh" },
		});
	});

	it("resumes a stored session without signing in again", async () => {
		const store = new MemoryStore();
		const pds = fakePds();

		store.set(KEY, JSON.stringify({ service: PDS, session }));

		const agent = await passwordAgent({
			identifier: "bot.example.com",
			password: "app-password",
			store,
			fetch: pds.request,
		});

		expect(agent.did).toBe(DID);
		expect(pds.calls).toContain("/xrpc/com.atproto.server.refreshSession");
		expect(pds.calls).not.toContain("/xrpc/com.atproto.server.createSession");
	});
});
