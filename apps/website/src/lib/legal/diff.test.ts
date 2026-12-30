import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	type DiffKind,
	diffDocuments,
	diffWords,
	type SectionChange,
	splitBlocks,
} from "./diff";

const read = (name: string) => {
	const url = new URL(`../../content/documents/${name}.md`, import.meta.url);

	return readFileSync(url, "utf8").replace(/^---[\s\S]*?---\n/, "");
};

const textOf = (sections: SectionChange[], kind: DiffKind) => {
	return sections
		.flatMap((section) => section.changes)
		.flatMap((change) => change.parts)
		.filter((part) => part.kind === kind)
		.map((part) => part.text)
		.join(" ");
};

describe("splitBlocks", () => {
	it("joins wrapped lines and separates list items", () => {
		expect(
			splitBlocks("## Title\n\nOne **two**\nthree.\n\n- [a](/b)\n  c\n- d"),
		).toEqual(["## Title", "One two three.", "a c", "d"]);
	});
});

describe("diffWords", () => {
	it("marks only the words that differ", () => {
		expect(diffWords("kept for 30 days", "kept for 90 days")).toEqual([
			{ kind: "same", text: "kept for" },
			{ kind: "removed", text: "30" },
			{ kind: "added", text: "90" },
			{ kind: "same", text: "days" },
		]);
	});
});

describe("diffDocuments", () => {
	it("returns nothing for documents that differ only in line breaks", () => {
		expect(diffDocuments("## A\n\nOne\ntwo.", "## A\n\nOne two.")).toEqual([]);
	});

	it("groups changes under the heading they belong to", () => {
		const sections = diffDocuments(
			"## A\n\nSame.\n\n## B\n\nWe keep logs for 30 days.",
			"## A\n\nSame.\n\n## B\n\nWe keep logs for 90 days.\n\n## C\n\nNew.",
		);

		expect(
			sections.map((section) => [
				section.title,
				section.changes.map((change) => change.kind),
			]),
		).toEqual([
			["B", ["changed"]],
			["C", ["added"]],
		]);
	});

	it.each(["privacy", "tos"])("covers every changed block of %s", (name) => {
		const before = read(name);
		const after = read(`${name}-upcoming`);
		const sections = diffDocuments(before, after);
		const kept = new Set(splitBlocks(before));

		const fresh = splitBlocks(after).filter(
			(block) => !kept.has(block) && !block.startsWith("#"),
		);

		const shown = sections
			.flatMap((section) => section.changes)
			.map((change) =>
				change.parts
					.filter((part) => part.kind !== "removed")
					.map((part) => part.text)
					.join(" "),
			);

		expect(fresh.length).toBeGreaterThan(0);
		expect(shown).toEqual(expect.arrayContaining(fresh));
		expect(textOf(sections, "added")).toContain("Protobase");
		expect(textOf(sections, "removed")).toContain("1 December 2026");

		expect(new Set(sections.map((section) => section.slug)).size).toBe(
			sections.length,
		);
	});
});
