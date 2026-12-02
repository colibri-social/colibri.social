import { nextTid, tidMillis } from "@colibri-social/lib";
import { describe, expect, it, vi } from "vitest";
import type { MessageView, ProfileView } from "../../../data/types";
import { authorGroupKey, orderedTimestamp, toChatMessage } from "./types";

const BRIDGE = "did:plc:matrixbridge";

const bridged = (remoteId: string): ProfileView => {
	return {
		did: BRIDGE,
		handle: "matrix.bridge.colibri.social",
		displayName: remoteId,
		isBot: false,
		syncBluesky: false,
		bridge: { registration: "3lbridgereg22", platform: "matrix", remoteId },
	};
};

const view = (
	rkey: string,
	author: ProfileView,
	createdAt: string,
): MessageView => {
	return {
		uri: `at://${author.did}/social.colibri.beta.message/${rkey}`,
		rkey,
		author,
		text: rkey,
		createdAt,
		labels: [],
	} as unknown as MessageView;
};

describe("authorGroupKey", () => {
	it("uses the DID for a Colibri account", () => {
		expect(authorGroupKey({ did: "did:plc:lou" })).toBe("did:plc:lou");
	});

	it("adds the registration and remote id for a bridged person", () => {
		expect(authorGroupKey(bridged("@max:matrix.org"))).toBe(
			`${BRIDGE} 3lbridgereg22 @max:matrix.org`,
		);
	});
});

describe("toChatMessage", () => {
	it("keeps the plain DID as author and gives each bridged person a group key", () => {
		const messages = [
			toChatMessage(
				view("a", bridged("@max:matrix.org"), "2026-10-18T09:00:00.000Z"),
			),
			toChatMessage(
				view("b", bridged("@june:matrix.org"), "2026-10-18T09:01:00.000Z"),
			),
			toChatMessage(
				view("c", bridged("@june:matrix.org"), "2026-10-18T09:02:00.000Z"),
			),
		];

		expect(messages.map((message) => message.author)).toEqual([
			BRIDGE,
			BRIDGE,
			BRIDGE,
		]);

		const [max, june, juneAgain] = messages.map((message) => message.groupKey);

		expect(max).not.toBe(june);
		expect(june).toBe(juneAgain);
	});
});

describe("orderedTimestamp", () => {
	const keyedAt = (iso: string) => {
		vi.useFakeTimers({ now: Date.parse(iso) });

		const key = nextTid();

		vi.useRealTimers();

		return key;
	};

	it("keeps createdAt when the record was written right after its key", () => {
		const rkey = keyedAt("2026-12-01T21:30:00.000Z");
		const createdAt = "2026-12-01T21:30:20.000Z";

		expect(orderedTimestamp({ rkey, createdAt })).toBe(createdAt);
	});

	it("uses the key time when createdAt runs past where the key sorts", () => {
		const rkey = keyedAt("2026-12-01T21:30:00.000Z");

		const timestamp = orderedTimestamp({
			rkey,
			createdAt: "2026-12-01T23:15:00.000Z",
		});

		expect(timestamp).toBe(new Date(tidMillis(rkey) ?? 0).toISOString());
	});

	it("keeps createdAt for keys that are not TIDs", () => {
		const createdAt = "2026-12-01T23:15:00.000Z";

		expect(orderedTimestamp({ rkey: "general", createdAt })).toBe(createdAt);
	});
});
