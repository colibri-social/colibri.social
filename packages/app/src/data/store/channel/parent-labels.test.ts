import { DELETED_MESSAGE_TYPE, MESSAGE_VIEW_TYPE } from "@colibri-social/lib";
import type { MessageView } from "@colibri-social/sdk";
import { describe, expect, it } from "vitest";
import { type MessageLabels, withParentLabels } from "./parent-labels";

const AUTHOR = "did:plc:author";
const SUBJECT = { did: AUTHOR, rkey: "parent" };

const HIDDEN = [
	{
		src: "did:plc:space",
		val: "hidden",
		createdAt: "2026-12-01T10:00:00.000Z",
	},
] as MessageLabels;

const replyTo = (parent: Record<string, unknown>) => {
	return { rkey: "reply", labels: [], parent } as unknown as MessageView;
};

const visible = (did: string, labels: MessageLabels = []) => {
	return replyTo({
		$type: MESSAGE_VIEW_TYPE,
		rkey: "parent",
		author: { did },
		text: "Hello",
		labels,
	});
};

const hide = () => {
	return HIDDEN;
};

describe("withParentLabels", () => {
	it("updates the parent copy inside a reply", () => {
		const [reply] = withParentLabels([visible(AUTHOR)], SUBJECT, hide);

		expect(reply?.parent).toMatchObject({ text: "Hello", labels: HIDDEN });
		expect(reply?.labels).toEqual([]);
	});

	it("restores the parent copy when the label goes away", () => {
		const list = [visible(AUTHOR, HIDDEN)];
		const [reply] = withParentLabels(list, SUBJECT, () => []);

		expect(reply?.parent).toMatchObject({ text: "Hello", labels: [] });
	});

	it("keeps the list when another author's message has the same key", () => {
		const list = [visible("did:plc:other")];

		expect(withParentLabels(list, SUBJECT, hide)).toBe(list);
	});

	it("keeps the list when the parent is a deleted stand-in", () => {
		const list = [replyTo({ $type: DELETED_MESSAGE_TYPE, rkey: "parent" })];

		expect(withParentLabels(list, SUBJECT, hide)).toBe(list);
	});

	it("keeps the list when the labels are the same", () => {
		const list = [visible(AUTHOR, HIDDEN)];

		expect(withParentLabels(list, SUBJECT, () => [...HIDDEN])).toBe(list);
	});
});
