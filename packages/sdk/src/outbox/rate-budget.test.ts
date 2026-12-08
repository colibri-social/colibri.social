import { describe, expect, it } from "vitest";
import type { SpaceRef } from "../types.js";
import { limitedCreateOf, RateBudget, type RateLimits } from "./rate-budget.js";

const GENERAL =
	"at:space/did:plc:one/social.colibri.beta.channel.text/general" as SpaceRef;

const RANDOM =
	"at:space/did:plc:one/social.colibri.beta.channel.text/random" as SpaceRef;

const ELSEWHERE =
	"at:space/did:plc:two/social.colibri.beta.channel.text/general" as SpaceRef;

const START = Date.parse("2026-12-08T12:00:00.000Z");

const LIMITS: RateLimits = {
	messages: [{ windowMs: 1000, channel: 2, space: 3, global: 4 }],
	reactions: [{ windowMs: 1000, channel: 5, space: 5, global: 5 }],
};

const keyAt = (millis: number) => {
	let value = (BigInt(millis * 1000) << 10n) | 7n;
	let key = "";

	for (let i = 0; i < 13; i++) {
		key = "234567abcdefghijklmnopqrstuvwxyz"[Number(value & 31n)] + key;
		value >>= 5n;
	}

	return key;
};

const budgetAt = (now: { value: number }) => {
	return new RateBudget({ limits: LIMITS, now: () => now.value });
};

describe("RateBudget", () => {
	it("holds a create once the channel limit is reached, until the oldest leaves the window", () => {
		const now = { value: START + 300 };
		const budget = budgetAt(now);

		budget.note("messages", GENERAL, keyAt(START), keyAt(START));
		expect(budget.check("messages", GENERAL)).toBeUndefined();

		budget.note("messages", GENERAL, keyAt(START + 200), keyAt(START + 200));
		expect(budget.check("messages", GENERAL)).toBe(START + 1000);
		expect(budget.check("messages", RANDOM)).toBeUndefined();
		expect(budget.check("reactions", GENERAL)).toBeUndefined();

		now.value = START + 1001;
		expect(budget.check("messages", GENERAL)).toBeUndefined();
	});

	it("counts the channels of one Space and every Space for the wider limits", () => {
		const now = { value: START + 500 };
		const budget = budgetAt(now);

		budget.note("messages", GENERAL, keyAt(START), keyAt(START));
		budget.note("messages", RANDOM, keyAt(START + 100), keyAt(START + 100));
		budget.note("messages", RANDOM, keyAt(START + 200), keyAt(START + 200));
		expect(budget.check("messages", GENERAL)).toBe(START + 1000);

		budget.note("messages", ELSEWHERE, keyAt(START + 300), keyAt(START + 300));
		expect(budget.check("messages", ELSEWHERE)).toBe(START + 1000);
	});

	it("holds everything until a block passes", () => {
		const now = { value: START };
		const budget = budgetAt(now);

		budget.block(START + 5000);
		expect(budget.check("reactions", GENERAL)).toBe(START + 5000);

		now.value = START + 5000;
		expect(budget.check("reactions", GENERAL)).toBeUndefined();
	});

	it("counts a record once when the outbox and the live echo both report it", () => {
		const now = { value: START + 100 };
		const budget = budgetAt(now);

		budget.note("messages", GENERAL, keyAt(START), keyAt(START));
		budget.note("messages", GENERAL, keyAt(START), keyAt(START));
		expect(budget.check("messages", GENERAL)).toBeUndefined();
	});

	it("lets everything through without limits", () => {
		const budget = new RateBudget({ now: () => START });

		for (let index = 0; index < 20; index += 1) {
			budget.note(
				"messages",
				GENERAL,
				keyAt(START - index),
				keyAt(START - index),
			);
		}

		expect(budget.check("messages", GENERAL)).toBeUndefined();
	});
});

describe("limitedCreateOf", () => {
	it("counts sends, forwards and added reactions", () => {
		expect(
			limitedCreateOf({
				t: "send",
				channel: GENERAL,
				rkey: "a",
				text: "",
				files: [],
			}),
		).toEqual({
			kind: "messages",
			channel: GENERAL,
			id: "a",
			rkey: "a",
		});

		expect(
			limitedCreateOf({
				t: "react",
				channel: GENERAL,
				rkey: "a",
				emoji: "👍",
				add: false,
				author: "did:plc:one" as never,
			}),
		).toBeUndefined();

		expect(
			limitedCreateOf({
				t: "react",
				channel: GENERAL,
				rkey: "a",
				emoji: "👍",
				add: true,
				author: "did:plc:one" as never,
			}),
		).toEqual({ kind: "reactions", channel: GENERAL, id: "a 👍" });

		expect(
			limitedCreateOf({ t: "delete", channel: GENERAL, rkey: "a" }),
		).toBeUndefined();
	});
});
