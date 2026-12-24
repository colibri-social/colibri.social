import type { MessageView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { type FailedRow, placeFailed } from "./place-failed";
import type { ChatMessage } from "./types";

const sent = (rkey: string, placement?: string): ChatMessage => {
	return {
		key: rkey,
		view: { rkey, placement } as unknown as MessageView,
	} as ChatMessage;
};

const failed = (rkey: string): FailedRow => {
	return { rkey, message: { key: `failed ${rkey}` } as ChatMessage };
};

const place = (
	messages: ChatMessage[],
	rows: FailedRow[],
	edges: { hasOlder?: boolean; hasNewer?: boolean } = {},
) => {
	return placeFailed(messages, rows, {
		messages: messages.flatMap((message) => message.view ?? []),
		hasOlder: edges.hasOlder ?? false,
		hasNewer: edges.hasNewer ?? false,
	}).map((message) => message.key);
};

describe("placeFailed", () => {
	it("puts a failed row between the messages around it", () => {
		expect(place([sent("b"), sent("d")], [failed("c")])).toEqual([
			"b",
			"failed c",
			"d",
		]);
	});

	it("puts the newest row last", () => {
		expect(place([sent("b"), sent("d")], [failed("e")])).toEqual([
			"b",
			"d",
			"failed e",
		]);
	});

	it("leaves out a row older than the loaded messages", () => {
		const list = [sent("b"), sent("d")];

		expect(place(list, [failed("a")], { hasOlder: true })).toEqual(["b", "d"]);
		expect(place(list, [failed("a")])).toEqual(["failed a", "b", "d"]);
	});

	it("leaves out a row newer than a detached window", () => {
		const list = [sent("b"), sent("d")];

		expect(place(list, [failed("e")], { hasNewer: true })).toEqual(["b", "d"]);
	});

	it("compares with the placement of a moved message", () => {
		expect(place([sent("b"), sent("a", "d")], [failed("c")])).toEqual([
			"b",
			"failed c",
			"a",
		]);
	});

	it("keeps several rows in the order of their keys", () => {
		const rows = [failed("f"), failed("c"), failed("e")];

		expect(place([sent("b"), sent("d")], rows)).toEqual([
			"b",
			"failed c",
			"d",
			"failed e",
			"failed f",
		]);
	});

	it("shows a row in a channel without messages", () => {
		expect(place([], [failed("a")], { hasOlder: true })).toEqual(["failed a"]);
	});
});
