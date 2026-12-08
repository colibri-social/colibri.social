import { Schema } from "prosemirror-model";
import {
	AllSelection,
	EditorState,
	type Selection,
	TextSelection,
} from "prosemirror-state";
import { describe, expect, it } from "vitest";
import { projectDoc } from "./block-projection";
import {
	activeFormats,
	applyFormatToggle,
	codePasteTransaction,
	type FormatKind,
	markdownLinkWrap,
} from "./editor-commands";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { content: "inline*", group: "block" },
		text: { group: "inline" },
	},
});

const docFrom = (source: string) => {
	return schema.nodes.doc.create(
		null,
		source
			.split("\n")
			.map((line) =>
				schema.nodes.paragraph.create(null, line ? schema.text(line) : null),
			),
	);
};

const selectAll = (source: string) => {
	const doc = docFrom(source);

	return EditorState.create({ doc, selection: new AllSelection(doc) });
};

const selectText = (source: string, start: number, end: number) => {
	const doc = docFrom(source);
	const { positions } = projectDoc(doc);

	return EditorState.create({
		doc,
		selection: TextSelection.create(doc, positions[start], positions[end]),
	});
};

const toggle = (state: EditorState, kind: FormatKind) => {
	const tr = state.tr;

	expect(applyFormatToggle(tr, kind)).toBe(true);

	return state.apply(tr);
};

const sourceOf = (state: EditorState) => {
	return projectDoc(state.doc).text;
};

const selectedText = ({
	doc,
	selection,
}: {
	doc: EditorState["doc"];
	selection: Selection;
}) => {
	return doc.textBetween(selection.from, selection.to, "\n");
};

describe("applyFormatToggle with select all", () => {
	it("wraps every line of a paragraph in one pair of markers", () => {
		const bold = toggle(selectAll("hello\nworld"), "bold");

		expect(sourceOf(bold)).toBe("**hello\nworld**");
		expect(selectedText(bold)).toBe("hello\nworld");
		expect(activeFormats({ state: bold }).has("bold")).toBe(true);

		const plain = toggle(bold, "bold");

		expect(sourceOf(plain)).toBe("hello\nworld");
		expect(activeFormats({ state: plain }).has("bold")).toBe(false);
	});

	it("wraps italic the same way", () => {
		const italic = toggle(selectAll("hello\nworld"), "italic");

		expect(sourceOf(italic)).toBe("*hello\nworld*");
		expect(activeFormats({ state: italic }).has("italic")).toBe(true);
		expect(sourceOf(toggle(italic, "italic"))).toBe("hello\nworld");
	});

	it("wraps each run of lines separately across a blank line", () => {
		const bold = toggle(selectAll("one\ntwo\n\nthree"), "bold");

		expect(sourceOf(bold)).toBe("**one\ntwo**\n\n**three**");
		expect(selectedText(bold)).toBe("one\ntwo**\n\n**three");
		expect(activeFormats({ state: bold }).has("bold")).toBe(true);

		const plain = toggle(bold, "bold");

		expect(sourceOf(plain)).toBe("one\ntwo\n\nthree");
		expect(selectedText(plain)).toBe("one\ntwo\n\nthree");
	});

	it("only wraps the runs that are not formatted yet", () => {
		const bold = toggle(selectAll("**one**\n\ntwo"), "bold");

		expect(sourceOf(bold)).toBe("**one**\n\n**two**");
		expect(sourceOf(toggle(bold, "bold"))).toBe("one\n\ntwo");
	});

	it("keeps list markers outside the markers", () => {
		const bold = toggle(selectAll("- seeds\n- suet"), "bold");

		expect(sourceOf(bold)).toBe("- **seeds**\n- **suet**");
		expect(activeFormats({ state: bold }).has("bold")).toBe(true);
		expect(sourceOf(toggle(bold, "bold"))).toBe("- seeds\n- suet");
	});

	it("keeps quote markers outside the markers", () => {
		const bold = toggle(selectAll("> seeds\n> suet"), "bold");

		expect(sourceOf(bold)).toBe("> **seeds\n> suet**");
		expect(activeFormats({ state: bold }).has("bold")).toBe(true);
		expect(sourceOf(toggle(bold, "bold"))).toBe("> seeds\n> suet");
	});

	it("splits runs where a quote starts or ends", () => {
		const bold = toggle(selectAll("seeds\n> suet"), "bold");

		expect(sourceOf(bold)).toBe("**seeds**\n> **suet**");
		expect(sourceOf(toggle(bold, "bold"))).toBe("seeds\n> suet");
	});

	it("leaves fenced code untouched", () => {
		const bold = toggle(selectAll("seeds\n\n```\ncode\n```"), "bold");

		expect(sourceOf(bold)).toBe("**seeds**\n\n```\ncode\n```");
	});
});

describe("applyFormatToggle with a text selection", () => {
	it("wraps the selected word and keeps it selected", () => {
		const bold = toggle(selectText("hello world", 6, 11), "bold");

		expect(sourceOf(bold)).toBe("hello **world**");
		expect(selectedText(bold)).toBe("world");
		expect(activeFormats({ state: bold }).has("bold")).toBe(true);

		const plain = toggle(bold, "bold");

		expect(sourceOf(plain)).toBe("hello world");
		expect(selectedText(plain)).toBe("world");
	});

	it("ignores an empty selection", () => {
		const state = selectText("hello", 2, 2);

		expect(applyFormatToggle(state.tr, "bold")).toBe(false);
	});
});

describe("markdownLinkWrap", () => {
	const url = "https://colibri.social/docs";

	const wrapped = (state: EditorState) => {
		const tr = markdownLinkWrap(state, url);

		return tr ? sourceOf(state.apply(tr)) : null;
	};

	it("wraps a selected word", () => {
		expect(wrapped(selectText("read the docs", 9, 13))).toBe(
			`read the [docs](${url})`,
		);
	});

	it("wraps the only line under select all", () => {
		expect(wrapped(selectAll("docs"))).toBe(`[docs](${url})`);
	});

	it("skips select all on an empty input", () => {
		expect(wrapped(selectAll(""))).toBeNull();
	});

	it("skips a whitespace selection", () => {
		expect(wrapped(selectText("a   b", 1, 4))).toBeNull();
	});

	it("skips a selection across lines", () => {
		expect(wrapped(selectAll("one\ntwo"))).toBeNull();
	});

	it("skips a selected URL", () => {
		expect(wrapped(selectText("https://old.example", 0, 19))).toBeNull();
	});

	it("skips a selected markdown link", () => {
		const source = "[docs](https://old.example)";

		expect(wrapped(selectText(source, 0, source.length))).toBeNull();
	});
});

describe("codePasteTransaction", () => {
	const paste = (state: EditorState, text: string) => {
		return sourceOf(state.apply(codePasteTransaction(state, text)));
	};

	it("keeps blank lines and shortcodes in pasted code", () => {
		const snippet = [
			'import { ColibriClient } from "@colibri-social/sdk";',
			"",
			"const client = await ColibriClient.login();",
			"",
			'client.on("message", () => "Pong :ping_pong:");',
		].join("\n");

		expect(paste(selectText("```ts\n", 6, 6), snippet)).toBe(
			`\`\`\`ts\n${snippet}`,
		);
	});

	it("treats CRLF line endings like LF", () => {
		expect(paste(selectText("```\n", 4, 4), "a\r\n\r\nb")).toBe("```\na\n\nb");
	});

	it("keeps consecutive blank lines", () => {
		expect(paste(selectText("```\n", 4, 4), "a\n\n\nb")).toBe("```\na\n\n\nb");
	});

	it("replaces a selection that spans lines", () => {
		expect(paste(selectText("```\none\ntwo", 5, 10), "x\n\ny")).toBe(
			"```\nox\n\nyo",
		);
	});
});
