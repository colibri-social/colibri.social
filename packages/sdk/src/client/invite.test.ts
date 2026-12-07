import type { Agent } from "@atproto/api";
import { describe, expect, it } from "vitest";
import { createFakeSession, json, xrpcError } from "../testing/fake-session.js";
import { ColibriClient } from "./client.js";
import { parseInvite } from "./invite.js";

const BOT = "did:plc:bot";
const LOUNGE = "did:plc:lounge";
const GET = "social.colibri.beta.community.getInvitation";
const JOIN = "social.colibri.beta.community.join";

const profile = (did: string) => {
	return {
		did,
		handle: "bot.test",
		displayName: "Bot",
		isBot: true,
		syncBluesky: false,
	};
};

const setup = () => {
	const fake = createFakeSession(BOT);

	fake.on(
		GET,
		json({
			community: { did: LOUNGE, name: "Lounge" },
			invitation: { code: "abc123" },
		}),
	);

	fake.on(
		JOIN,
		json({
			status: "joined",
			member: {
				actor: profile(BOT),
				roles: [],
				joinedAt: "2026-12-07T00:00:00.000Z",
			},
		}),
	);

	const client = new ColibriClient({
		agent: fake.session as unknown as Agent,
		fetch: async () => json({ nodes: [] }),
	});

	return { fake, client };
};

describe("parseInvite", () => {
	it("reads a bare code", () => {
		expect(parseInvite("  abc123 ")).toEqual({ code: "abc123" });
	});

	it("reads invite links with and without a Space", () => {
		expect(parseInvite("https://colibri.social/invite/abc123")).toEqual({
			code: "abc123",
		});

		expect(
			parseInvite(`https://colibri.social/app/invite/${LOUNGE}/abc123`),
		).toEqual({ community: LOUNGE, code: "abc123" });

		expect(parseInvite(`colibri://invite/${LOUNGE}/abc123`)).toEqual({
			community: LOUNGE,
			code: "abc123",
		});

		expect(parseInvite(`${LOUNGE}/abc123`)).toEqual({
			community: LOUNGE,
			code: "abc123",
		});
	});

	it("rejects a link that holds no invite", () => {
		expect(() => parseInvite("https://colibri.social/app")).toThrow(
			expect.objectContaining({ code: "InvitationNotFound" }),
		);
	});
});

describe("ColibriClient.join", () => {
	it("looks up the Space for a bare code and joins it", async () => {
		const { fake, client } = setup();
		const result = await client.join("abc123");

		expect(fake.callsTo(GET)[0]?.params.get("code")).toBe("abc123");

		expect(fake.callsTo(JOIN)[0]?.body).toEqual({
			community: LOUNGE,
			invitation: "abc123",
		});

		expect(result.status).toBe("joined");
		expect(result.space.did).toBe(LOUNGE);
		expect(result.member?.did).toBe(BOT);
		client.close();
	});

	it("skips the lookup when the link names the Space", async () => {
		const { fake, client } = setup();

		await client.join(`https://colibri.social/invite/${LOUNGE}/abc123`);

		expect(fake.callsTo(GET)).toEqual([]);
		expect(fake.callsTo(JOIN)).toHaveLength(1);
		client.close();
	});

	it("passes on the AppView's refusal", async () => {
		const { fake, client } = setup();

		fake.on(JOIN, xrpcError(400, "Banned"));

		await expect(client.join(`${LOUNGE}/abc123`)).rejects.toMatchObject({
			code: "Banned",
		});

		client.close();
	});
});
