export type DiffKind = "same" | "added" | "removed";

export type DiffPart = {
	kind: DiffKind;
	text: string;
};

type BlockChange = {
	kind: "added" | "removed" | "changed";
	parts: DiffPart[];
};

export type SectionChange = {
	title: string;
	slug: string;
	changes: BlockChange[];
};

const INTRODUCTION = "Introduction";
const SIMILARITY_THRESHOLD = 0.4;
const HEADING = /^#{2,6}\s+/;
const LIST_ITEM = /^\s*[-*]\s+/;

const plainText = (markdown: string) => {
	return markdown
		.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
		.replace(/\*\*|`/g, "")
		.replace(/\s+/g, " ")
		.trim();
};

export const splitBlocks = (markdown: string): string[] => {
	const blocks: string[] = [];
	let lines: string[] = [];

	const flush = () => {
		if (lines.length > 0) blocks.push(lines.join(" "));

		lines = [];
	};

	for (const line of markdown.split("\n")) {
		if (!line.trim() || HEADING.test(line) || LIST_ITEM.test(line)) flush();
		if (line.trim()) lines.push(line.trim());
	}

	flush();

	return blocks.map((block) =>
		HEADING.test(block) ? block : plainText(block.replace(LIST_ITEM, "")),
	);
};

const diffSequence = (
	before: readonly string[],
	after: readonly string[],
): DiffPart[] => {
	const lengths = Array.from({ length: before.length + 1 }, () =>
		new Array<number>(after.length + 1).fill(0),
	);

	for (let i = before.length - 1; i >= 0; i--) {
		for (let j = after.length - 1; j >= 0; j--) {
			lengths[i][j] =
				before[i] === after[j]
					? lengths[i + 1][j + 1] + 1
					: Math.max(lengths[i + 1][j], lengths[i][j + 1]);
		}
	}

	const parts: DiffPart[] = [];
	let i = 0;
	let j = 0;

	while (i < before.length || j < after.length) {
		if (i < before.length && j < after.length && before[i] === after[j]) {
			parts.push({ kind: "same", text: before[i] });
			i++;
			j++;
		} else if (
			j === after.length ||
			(i < before.length && lengths[i + 1][j] >= lengths[i][j + 1])
		) {
			parts.push({ kind: "removed", text: before[i] });
			i++;
		} else {
			parts.push({ kind: "added", text: after[j] });
			j++;
		}
	}

	return parts;
};

export const diffWords = (before: string, after: string): DiffPart[] => {
	const merged: DiffPart[] = [];

	for (const part of diffSequence(before.split(" "), after.split(" "))) {
		const last = merged.at(-1);

		if (last?.kind === part.kind) last.text += ` ${part.text}`;
		else merged.push({ ...part });
	}

	return merged;
};

const similarity = (before: string, after: string) => {
	const words = before.split(" ");
	const others = after.split(" ");

	const shared = diffSequence(words, others).filter(
		(part) => part.kind === "same",
	).length;

	return (2 * shared) / (words.length + others.length);
};

const pairBlocks = (removed: string[], added: string[]): BlockChange[] => {
	const changes: BlockChange[] = [];
	let next = 0;

	const removeUntil = (end: number) => {
		for (const text of removed.slice(next, end)) {
			changes.push({ kind: "removed", parts: [{ kind: "removed", text }] });
		}
	};

	for (const text of added) {
		const match = removed.findIndex(
			(candidate, index) =>
				index >= next && similarity(candidate, text) >= SIMILARITY_THRESHOLD,
		);

		if (match === -1) {
			changes.push({ kind: "added", parts: [{ kind: "added", text }] });

			continue;
		}

		removeUntil(match);
		changes.push({ kind: "changed", parts: diffWords(removed[match], text) });
		next = match + 1;
	}

	removeUntil(removed.length);

	return changes;
};

const slugOf = (title: string) => {
	return title
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
};

export const diffDocuments = (
	before: string,
	after: string,
): SectionChange[] => {
	const sections: SectionChange[] = [];
	let title = INTRODUCTION;
	let removed: string[] = [];
	let added: string[] = [];

	const flush = () => {
		const changes = pairBlocks(removed, added);

		removed = [];
		added = [];

		if (changes.length === 0) return;

		const last = sections.at(-1);

		if (last?.title === title) last.changes.push(...changes);
		else sections.push({ title, slug: slugOf(title), changes });
	};

	for (const part of diffSequence(splitBlocks(before), splitBlocks(after))) {
		if (HEADING.test(part.text)) {
			flush();

			if (part.kind === "removed") removed.push(plainText(part.text));
			else title = plainText(part.text.replace(HEADING, ""));

			continue;
		}

		if (part.kind === "same") flush();
		if (part.kind === "removed") removed.push(part.text);
		if (part.kind === "added") added.push(part.text);
	}

	flush();

	return sections;
};
