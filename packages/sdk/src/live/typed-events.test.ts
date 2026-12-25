import { describe, expect, it } from "vitest";
import type { LiveEvent } from "../events.js";
import type { Did, MemberView, MessageView, SpaceRef } from "../types.js";
import { typedEvent } from "./typed-events.js";

const COMMUNITY: Did = "did:plc:colibrihqspace2a4b6c8d";
const ALICE: Did = "did:plc:alice";

const GENERAL =
	`at:space/${COMMUNITY}/social.colibri.beta.channel.text/general` as SpaceRef;

const message = { rkey: "3kmsg", text: "hi" } as unknown as MessageView;
const member = { actor: { did: ALICE } } as unknown as MemberView;

const typed = (event: LiveEvent) => {
	return typedEvent(event);
};

describe("typedEvent", () => {
	it("names message creates, updates and deletes", () => {
		expect(
			typed({
				$type: "messageEvent",
				event: "create",
				channel: GENERAL,
				message,
			}),
		).toEqual({ name: "message", payload: { channel: GENERAL, message } });

		expect(
			typed({
				$type: "messageEvent",
				event: "update",
				channel: GENERAL,
				message,
			}),
		).toEqual({
			name: "messageUpdate",
			payload: { channel: GENERAL, message },
		});

		expect(
			typed({
				$type: "messageEvent",
				event: "delete",
				channel: GENERAL,
				rkey: "3kgone",
			}),
		).toEqual({
			name: "messageDelete",
			payload: { channel: GENERAL, rkey: "3kgone" },
		});
	});

	it("skips messages a bridge imported from earlier history", () => {
		expect(
			typed({
				$type: "messageEvent",
				event: "create",
				channel: GENERAL,
				message,
				imported: true,
			}),
		).toBeUndefined();

		expect(
			typed({
				$type: "historyEvent",
				channel: GENERAL,
				oldest: "3kaaa",
				newest: "3kzzz",
			}),
		).toBeUndefined();
	});

	it("splits reactions into adds and removes", () => {
		const reaction = {
			channel: GENERAL,
			target: { did: ALICE, rkey: "3kmsg" },
			emoji: "🏓",
			actor: ALICE,
		};

		expect(
			typed({ $type: "reactionEvent", event: "create", ...reaction }),
		).toEqual({ name: "reactionAdd", payload: reaction });

		expect(
			typed({ $type: "reactionEvent", event: "delete", ...reaction }),
		).toEqual({ name: "reactionRemove", payload: reaction });
	});

	it("names member joins, updates and leaves", () => {
		expect(
			typed({ $type: "memberJoinEvent", community: COMMUNITY, member }),
		).toEqual({
			name: "memberJoin",
			payload: { community: COMMUNITY, member },
		});

		expect(
			typed({ $type: "memberUpdateEvent", community: COMMUNITY, member }),
		).toEqual({
			name: "memberUpdate",
			payload: { community: COMMUNITY, member },
		});

		expect(
			typed({
				$type: "memberLeaveEvent",
				community: COMMUNITY,
				subject: ALICE,
			}),
		).toEqual({
			name: "memberLeave",
			payload: { community: COMMUNITY, subject: ALICE },
		});
	});

	it("leaves other events untyped", () => {
		expect(
			typed({ $type: "communityRemovedEvent", community: COMMUNITY }),
		).toBeUndefined();
	});
});
