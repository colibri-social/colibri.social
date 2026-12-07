import { ColibriError } from "@colibri-social/lib";
import { describe, expect, it } from "vitest";
import { json } from "../testing/fake-session.js";
import { resolveDid, resolvePds } from "./identity.js";

const DID = "did:plc:bot";

const fetchFrom = (routes: Record<string, () => Response>) => {
	const seen: string[] = [];

	const request = (async (input: string | URL) => {
		const url = String(input);

		seen.push(url);

		const match = Object.keys(routes).find((prefix) => url.startsWith(prefix));

		return match ? routes[match]?.() : new Response("", { status: 404 });
	}) as typeof fetch;

	return { request, seen };
};

describe("resolveDid", () => {
	it("returns a DID unchanged", async () => {
		expect(await resolveDid(DID)).toBe(DID);
	});

	it("asks the AppView first", async () => {
		const { request } = fetchFrom({
			"https://api.colibri.test/xrpc/com.atproto.identity.resolveHandle": () =>
				json({ did: DID }),
		});

		const did = await resolveDid("@Bot.Example.com", {
			appView: "https://api.colibri.test",
			fetch: request,
		});

		expect(did).toBe(DID);
	});

	it("falls back to the well-known file and then DNS", async () => {
		const wellKnown = fetchFrom({
			"https://bot.example.com/.well-known/atproto-did": () =>
				new Response(`${DID}\n`),
		});

		expect(
			await resolveDid("bot.example.com", { fetch: wellKnown.request }),
		).toBe(DID);

		const dns = fetchFrom({
			"https://cloudflare-dns.com/dns-query": () =>
				json({ Answer: [{ data: `"did=${DID}"` }] }),
		});

		expect(await resolveDid("bot.example.com", { fetch: dns.request })).toBe(
			DID,
		);
	});

	it("throws HandleNotFound when nothing resolves", async () => {
		const { request } = fetchFrom({});

		await expect(
			resolveDid("nobody.example.com", { fetch: request }),
		).rejects.toMatchObject({ code: "HandleNotFound" });
	});
});

describe("resolvePds", () => {
	it("reads the PDS from the PLC directory", async () => {
		const { request, seen } = fetchFrom({
			"https://plc.test/did:plc:bot": () =>
				json({
					service: [
						{
							id: "#atproto_pds",
							type: "AtprotoPersonalDataServer",
							serviceEndpoint: "https://pds.example.com/",
						},
					],
				}),
		});

		const pds = await resolvePds(DID, {
			plc: "https://plc.test/",
			fetch: request,
		});

		expect(pds).toBe("https://pds.example.com");
		expect(seen).toEqual(["https://plc.test/did:plc:bot"]);
	});

	it("reads a did:web document from its host", async () => {
		const { request } = fetchFrom({
			"https://bot.example.com/.well-known/did.json": () =>
				json({
					service: [
						{
							id: "did:web:bot.example.com#atproto_pds",
							serviceEndpoint: "https://pds.example.com",
						},
					],
				}),
		});

		expect(
			await resolvePds("did:web:bot.example.com", { fetch: request }),
		).toBe("https://pds.example.com");
	});

	it("throws when the document names no PDS", async () => {
		const { request } = fetchFrom({
			"https://plc.directory/": () => json({ service: [] }),
		});

		await expect(resolvePds(DID, { fetch: request })).rejects.toBeInstanceOf(
			ColibriError,
		);
	});
});
