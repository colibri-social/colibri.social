import { foldText } from "./fold-text";

const SEPARATORS = /[_-]/g;

const compact = (value: string) => {
	return value.replaceAll(SEPARATORS, "");
};

export const emojiNameRank = (
	name: string,
	query: string,
): number | undefined => {
	const foldedName = foldText(name);
	const foldedQuery = foldText(query);

	if (foldedName.startsWith(foldedQuery)) return 0;
	if (foldedName.includes(foldedQuery)) return 1;

	const compactName = compact(foldedName);
	const compactQuery = compact(foldedQuery);

	if (!compactQuery) return undefined;
	if (compactName.startsWith(compactQuery)) return 2;
	if (compactName.includes(compactQuery)) return 3;

	return undefined;
};
