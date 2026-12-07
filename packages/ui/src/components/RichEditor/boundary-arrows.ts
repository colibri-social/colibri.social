import { Extension } from "@tiptap/core";
import { type EditorState, Selection, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

type Edge = "start" | "end";

const edgePos = (state: EditorState, edge: Edge) => {
	const selection =
		edge === "start"
			? Selection.atStart(state.doc)
			: Selection.atEnd(state.doc);

	return selection.head;
};

export const headAtEdge = (state: EditorState, edge: Edge) => {
	return state.selection.head === edgePos(state, edge);
};

export const headInEdgeBlock = (state: EditorState, edge: Edge) => {
	const index = state.selection.$head.index(0);

	return edge === "start" ? index === 0 : index === state.doc.childCount - 1;
};

const holdAtEdge = (view: EditorView, edge: Edge) => {
	return headAtEdge(view.state, edge);
};

const moveToEdge = (view: EditorView, edge: Edge, extend: boolean) => {
	const { state } = view;
	const direction = edge === "start" ? "up" : "down";

	if (!headInEdgeBlock(state, edge)) return false;
	if (!view.endOfTextblock(direction)) return false;
	if (headAtEdge(state, edge)) return true;

	const head = edgePos(state, edge);
	const anchor = extend ? state.selection.anchor : head;

	view.dispatch(
		state.tr
			.setSelection(TextSelection.create(state.doc, anchor, head))
			.scrollIntoView(),
	);

	return true;
};

export const BoundaryArrows = Extension.create({
	name: "boundaryArrows",
	priority: 10,
	addKeyboardShortcuts() {
		return {
			ArrowRight: () => holdAtEdge(this.editor.view, "end"),
			"Shift-ArrowRight": () => holdAtEdge(this.editor.view, "end"),
			ArrowLeft: () => holdAtEdge(this.editor.view, "start"),
			"Shift-ArrowLeft": () => holdAtEdge(this.editor.view, "start"),
			ArrowDown: () => moveToEdge(this.editor.view, "end", false),
			"Shift-ArrowDown": () => moveToEdge(this.editor.view, "end", true),
			ArrowUp: () => moveToEdge(this.editor.view, "start", false),
			"Shift-ArrowUp": () => moveToEdge(this.editor.view, "start", true),
		};
	},
});
