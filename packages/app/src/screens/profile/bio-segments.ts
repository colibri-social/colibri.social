import { isValidDomain } from "@colibri-social/ui";

export type BioSegment =
	| { kind: "text"; text: string }
	| { kind: "link"; text: string; href: string }
	| { kind: "mention"; text: string; handle: string };

const BOUNDARY = String.raw`(?<![\p{L}\p{M}\p{N}_@.\-/])`;
const WORD_END = String.raw`(?![\p{L}\p{M}\p{N}_])`;
const URL_CHARS = String.raw`[^\s<>"“”「」『』、。，！？]`;

const ASCII_LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";

const UNICODE_LABEL = String.raw`[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]{0,61}[\p{L}\p{M}\p{N}])?`;

const SKIPPED = [
	String.raw`[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+`,
	String.raw`@[\w.-]+@[\p{L}\p{N}.-]+`,
	String.raw`did:[a-z]+:[\w.:%-]+`,
	String.raw`at:space/\S*`,
	String.raw`(?!https?:)[a-z][a-z0-9+.-]*://\S*`,
].join("|");

const TOKEN_PATTERN = new RegExp(
	[
		`${BOUNDARY}(?:(?:${SKIPPED})`,
		`(?<url>https?://${URL_CHARS}+)`,
		`@(?<handle>${ASCII_LABEL}(?:\\.${ASCII_LABEL})+)${WORD_END}`,
		`(?<domain>${UNICODE_LABEL}(?:\\.${UNICODE_LABEL})+)${WORD_END}(?<suffix>(?::\\d{1,5}(?!\\d))?(?:[/?#]${URL_CHARS}*)?))`,
	].join("|"),
	"giu",
);

const TRAILING_PUNCTUATION = /(?:['’]s|[.,;:!?'"‘’“”]+)$/i;
const TITLE_CASE_TLD = /\.\p{Lu}\p{Ll}+$/u;
const MAX_DOMAIN_LENGTH = 253;

const BRACKETS = [
	["(", ")"],
	["[", "]"],
	["{", "}"],
] as const;

const endsWithUnbalancedClose = (value: string) => {
	return BRACKETS.some(
		([open, close]) =>
			value.endsWith(close) &&
			value.split(open).length < value.split(close).length,
	);
};

const trimTrailing = (value: string) => {
	let current = value;

	for (;;) {
		const next = endsWithUnbalancedClose(current)
			? current.slice(0, -1)
			: current.replace(TRAILING_PUNCTUATION, "");

		if (next === current) return current;

		current = next;
	}
};

const isLinkableUrl = (href: string) => {
	try {
		const { username, password } = new URL(href);

		return !username && !password;
	} catch {
		return false;
	}
};

const isKnownDomain = (domain: string) => {
	return domain.length <= MAX_DOMAIN_LENGTH && isValidDomain(domain);
};

const linkSegment = (text: string, href: string): BioSegment | undefined => {
	return isLinkableUrl(href) ? { kind: "link", text, href } : undefined;
};

const segmentOf = (match: RegExpMatchArray): BioSegment | undefined => {
	const { url, handle, domain, suffix } = match.groups ?? {};

	if (url) {
		const text = trimTrailing(url);

		return linkSegment(text, text);
	}

	if (handle) {
		if (!isKnownDomain(handle) || /\.arpa$/i.test(handle)) return undefined;

		return { kind: "mention", text: `@${handle}`, handle };
	}

	if (!domain || !isKnownDomain(domain)) return undefined;

	const text = trimTrailing(`${domain}${suffix ?? ""}`);

	if (text === domain && TITLE_CASE_TLD.test(domain)) return undefined;

	return linkSegment(text, `https://${text}`);
};

export const bioSegments = (text: string): BioSegment[] => {
	const segments: BioSegment[] = [];
	let cursor = 0;

	for (const match of text.matchAll(TOKEN_PATTERN)) {
		const segment = segmentOf(match);

		if (!segment) continue;

		if (match.index > cursor) {
			segments.push({ kind: "text", text: text.slice(cursor, match.index) });
		}

		segments.push(segment);
		cursor = match.index + segment.text.length;
	}

	if (cursor < text.length) {
		segments.push({ kind: "text", text: text.slice(cursor) });
	}

	return segments;
};
