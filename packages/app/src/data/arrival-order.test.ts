import type { MessageView, SpaceRef } from "@colibri-social/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createArrivalOrder, withArrivalOrder } from "./arrival-order";

const channel = "at:space/did:plc:a/channel" as SpaceRef;
const other = "at:space/did:plc:a/other" as SpaceRef;

const message = (rkey: string) => {
	return { rkey } as MessageView;
};

const rkeysOf = (list: readonly MessageView[]) => {
	return list.map((entry) => entry.rkey);
};

describe("arrival order", () => {
	it("keeps rkey order without a confirmed send", () => {
		const arrivals = createArrivalOrder();
		const list = [message("3aaa"), message("3aab")];

		arrivals.arrive(channel, "3aaa");

		expect(arrivals.order(channel, list)).toBe(list);
	});

	it("holds an older arrival below the confirmed send", () => {
		const arrivals = createArrivalOrder();

		arrivals.confirm(channel, "3aac");
		arrivals.arrive(channel, "3aab");

		const ordered = arrivals.order(channel, [
			message("3aaa"),
			message("3aab"),
			message("3aac"),
			message("3aad"),
		]);

		expect(rkeysOf(ordered)).toEqual(["3aaa", "3aac", "3aab", "3aad"]);
	});

	it("keeps held arrivals in arrival order", () => {
		const arrivals = createArrivalOrder();

		arrivals.confirm(channel, "3aac");
		arrivals.arrive(channel, "3aab");
		arrivals.arrive(channel, "3aaa");

		const ordered = arrivals.order(channel, [
			message("3aaa"),
			message("3aab"),
			message("3aac"),
		]);

		expect(rkeysOf(ordered)).toEqual(["3aac", "3aab", "3aaa"]);
	});

	it("leaves newer arrivals and other channels alone", () => {
		const arrivals = createArrivalOrder();
		const list = [message("3aaa"), message("3aab")];

		arrivals.confirm(channel, "3aaa");
		arrivals.arrive(channel, "3aab");
		arrivals.arrive(other, "3aaa");

		expect(arrivals.order(channel, list)).toBe(list);
		expect(arrivals.order(other, list)).toBe(list);
	});

	it("keeps a placement when the anchor moves on", () => {
		const arrivals = createArrivalOrder();

		arrivals.confirm(channel, "3aac");
		arrivals.arrive(channel, "3aab");
		arrivals.confirm(channel, "3aae");
		arrivals.arrive(channel, "3aab");

		const ordered = arrivals.order(channel, [
			message("3aab"),
			message("3aac"),
			message("3aad"),
			message("3aae"),
		]);

		expect(rkeysOf(ordered)).toEqual(["3aac", "3aab", "3aad", "3aae"]);
	});

	it("memoizes on the input list", () => {
		const arrivals = createArrivalOrder();
		const list = [message("3aab"), message("3aac")];

		arrivals.confirm(channel, "3aac");
		arrivals.arrive(channel, "3aab");

		const shown = withArrivalOrder(() => list, arrivals, channel);

		expect(shown()).toBe(shown());
		expect(rkeysOf(shown())).toEqual(["3aac", "3aab"]);
	});

	describe("sends confirmed after a same-time arrival", () => {
		beforeEach(() => {
			vi.useFakeTimers();
			vi.setSystemTime(10_000);
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it("keeps your send below a message that arrived right after it", () => {
			const arrivals = createArrivalOrder();
			const sentAt = Date.now();

			vi.advanceTimersByTime(200);
			arrivals.arrive(channel, "3aac");
			vi.advanceTimersByTime(300);
			arrivals.confirm(channel, "3aab", sentAt);
			arrivals.arrive(channel, "3aab");

			const ordered = arrivals.order(channel, [
				message("3aaa"),
				message("3aab"),
				message("3aac"),
			]);

			expect(rkeysOf(ordered)).toEqual(["3aaa", "3aac", "3aab"]);
		});

		it("sorts your send above a message that arrived a second later", () => {
			const arrivals = createArrivalOrder();
			const sentAt = Date.now();
			const list = [message("3aab"), message("3aac")];

			vi.advanceTimersByTime(1000);
			arrivals.arrive(channel, "3aac");
			vi.advanceTimersByTime(1000);
			arrivals.confirm(channel, "3aab", sentAt);
			arrivals.arrive(channel, "3aab");

			expect(arrivals.order(channel, list)).toBe(list);
		});

		it("only stays below the arrivals inside the window", () => {
			const arrivals = createArrivalOrder();
			const sentAt = Date.now();

			vi.advanceTimersByTime(200);
			arrivals.arrive(channel, "3aac");
			vi.advanceTimersByTime(1000);
			arrivals.arrive(channel, "3aad");
			arrivals.confirm(channel, "3aab", sentAt);

			const ordered = arrivals.order(channel, [
				message("3aab"),
				message("3aac"),
				message("3aad"),
			]);

			expect(rkeysOf(ordered)).toEqual(["3aac", "3aab", "3aad"]);
		});

		it("holds a later arrival older than the shown send below it", () => {
			const arrivals = createArrivalOrder();
			const sentAt = Date.now();

			vi.advanceTimersByTime(200);
			arrivals.arrive(channel, "3aad");
			arrivals.confirm(channel, "3aab", sentAt);
			vi.advanceTimersByTime(2000);
			arrivals.arrive(channel, "3aac");

			const ordered = arrivals.order(channel, [
				message("3aab"),
				message("3aac"),
				message("3aad"),
			]);

			expect(rkeysOf(ordered)).toEqual(["3aad", "3aab", "3aac"]);
		});
	});
});
