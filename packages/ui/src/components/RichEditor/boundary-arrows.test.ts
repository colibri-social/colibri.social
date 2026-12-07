import { Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vitest";
import { headAtEdge, headInEdgeBlock } from "./boundary-arrows";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block" },
		text: { group: "inline" },
		mention: { group: "inline", inline: true, atom: true },
	},
});

const paragraph = (line: string) => {
	return schema.nodes.paragraph.create(null, line ? schema.text(line) : null);
};

const stateAt = (doc: ReturnType<typeof schema.node>, pos: number) => {
	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, pos),
	});
};

const docFrom = (source: string) => {
	return schema.nodes.doc.create(null, source.split("\n").map(paragraph));
};

describe("headAtEdge", () => {
	it("treats the caret in an empty doc as both edges", () => {
		const state = stateAt(docFrom(""), 1);

		expect(headAtEdge(state, "start")).toBe(true);
		expect(headAtEdge(state, "end")).toBe(true);
	});

	it("detects the caret at the end of the text", () => {
		const state = stateAt(docFrom("hello"), 6);

		expect(headAtEdge(state, "end")).toBe(true);
		expect(headAtEdge(state, "start")).toBe(false);
	});

	it("detects the caret at the start of the text", () => {
		const state = stateAt(docFrom("hello"), 1);

		expect(headAtEdge(state, "start")).toBe(true);
		expect(headAtEdge(state, "end")).toBe(false);
	});

	it("leaves a caret inside the text alone", () => {
		const state = stateAt(docFrom("hello"), 3);

		expect(headAtEdge(state, "start")).toBe(false);
		expect(headAtEdge(state, "end")).toBe(false);
	});

	it("uses the end of the last paragraph in a multi-line doc", () => {
		const doc = docFrom("one\ntwo");

		expect(headAtEdge(stateAt(doc, 4), "end")).toBe(false);
		expect(headAtEdge(stateAt(doc, doc.content.size - 1), "end")).toBe(true);
	});

	it("counts the position after a trailing mention as the end", () => {
		const doc = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(null, [
				schema.text("hi "),
				schema.nodes.mention.create(),
			]),
		]);

		expect(headAtEdge(stateAt(doc, 4), "end")).toBe(false);
		expect(headAtEdge(stateAt(doc, 5), "end")).toBe(true);
	});
});

describe("headInEdgeBlock", () => {
	const doc = docFrom("one\ntwo\nthree");

	it("detects the first paragraph", () => {
		const state = stateAt(doc, 2);

		expect(headInEdgeBlock(state, "start")).toBe(true);
		expect(headInEdgeBlock(state, "end")).toBe(false);
	});

	it("leaves a middle paragraph alone", () => {
		const state = stateAt(doc, 7);

		expect(headInEdgeBlock(state, "start")).toBe(false);
		expect(headInEdgeBlock(state, "end")).toBe(false);
	});

	it("detects the last paragraph", () => {
		const state = stateAt(doc, 12);

		expect(headInEdgeBlock(state, "start")).toBe(false);
		expect(headInEdgeBlock(state, "end")).toBe(true);
	});

	it("treats a single paragraph as both edges", () => {
		const state = stateAt(docFrom("solo"), 3);

		expect(headInEdgeBlock(state, "start")).toBe(true);
		expect(headInEdgeBlock(state, "end")).toBe(true);
	});
});
