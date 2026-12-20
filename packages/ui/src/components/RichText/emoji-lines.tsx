import type { JSX } from "solid-js";
import { emojiOnlyCount } from "../../utils/emoji";

type LineBounds = {
	startsLine: boolean;
	endsText: boolean;
};

type LineRun = {
	tight: boolean;
	lines: string[];
};

const emojiLineFlags = (lines: string[], bounds: LineBounds) => {
	return lines.map((line, index) => {
		const startsLine = index > 0 || bounds.startsLine;
		const endsLine = index < lines.length - 1 || bounds.endsText;

		return startsLine && endsLine && emojiOnlyCount(line) > 0;
	});
};

const lineRuns = (lines: string[], bounds: LineBounds) => {
	const flags = emojiLineFlags(lines, bounds);
	const runs: LineRun[] = [];

	for (const [index, line] of lines.entries()) {
		const tight = flags[index] && (flags[index - 1] || flags[index + 1]);
		const current = runs[runs.length - 1];

		if (current?.tight === tight) current.lines.push(line);
		else runs.push({ tight, lines: [line] });
	}

	return runs;
};

const hiddenBreak = () => {
	return <span class="hidden">{"\n"}</span>;
};

const blankLine = () => {
	return <span data-blank-line="" aria-hidden="true" class="block h-lh" />;
};

export const withEmojiLines = (
	segment: string,
	bounds: LineBounds,
	render: (text: string) => JSX.Element,
): JSX.Element => {
	if (!segment.includes("\n")) return render(segment);

	const runs = lineRuns(segment.split("\n"), bounds);

	if (!runs.some((run) => run.tight)) return render(segment);

	return runs.map((run, index) => {
		const text = run.lines.join("\n");

		if (run.tight) {
			return (
				<span data-emoji-line="" class="block leading-[1.125]">
					{render(text)}
				</span>
			);
		}

		const before = index > 0;
		const after = index < runs.length - 1;

		return [
			before && hiddenBreak(),
			text && render(text),
			after && hiddenBreak(),
			after && text.endsWith("\n") && blankLine(),
		];
	});
};
