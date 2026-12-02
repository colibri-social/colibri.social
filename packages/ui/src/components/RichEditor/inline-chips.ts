import { findAutolinks } from "@colibri-social/lib";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, type Transaction } from "prosemirror-state";
import { codeContextAt } from "../../utils/rich-text/code-context";
import { projectDoc } from "./block-projection";
import { linkChipAttrs } from "./facets-to-prosemirror";
import type { LinkMatch, MemberSuggestion } from "./types";

export type InlineChipMatch =
	| { kind: "did"; start: number; end: number; did: string }
	| { kind: "link"; start: number; end: number; uri: string };

export type InlineChipsOptions = {
	resolveMember: (did: string) => MemberSuggestion | undefined;
	resolveProfile: (did: string) => Promise<MemberSuggestion | undefined>;
	matchLink: (uri: string) => LinkMatch | null;
	plainPaste: () => boolean;
};

type FindOptions = {
	links?: boolean;
	openEnded?: boolean;
};

const DID_WEB = "did:web:[a-zA-Z0-9.%-]+(?::[a-zA-Z0-9.%-]+)*";
const DID_PLC = "did:plc:[a-z2-7]{24}";
const BARE_PLC = new RegExp(`@(${DID_PLC})(?![a-zA-Z0-9])`, "g");
const BARE_WEB = new RegExp(`@(${DID_WEB})(?=\\s)`, "g");
const BARE_WEB_OPEN = new RegExp(`@(${DID_WEB})(?=\\s|$)`, "g");
const OBJECT_REPLACEMENT = "￼";

export const isEscapedBefore = (text: string, index: number) => {
	let count = 0;

	for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) count++;

	return count % 2 === 1;
};

const bareAllowed = (text: string, at: number) => {
	return at === 0 || /[\s(]/.test(text[at - 1] ?? "");
};

const didMatches = (text: string, openEnded: boolean): InlineChipMatch[] => {
	const found: InlineChipMatch[] = [];

	const collect = (pattern: RegExp) => {
		for (const match of text.matchAll(pattern)) {
			const start = match.index ?? 0;

			if (!bareAllowed(text, start)) continue;

			found.push({
				kind: "did",
				start,
				end: start + match[0].length,
				did: match[1] ?? "",
			});
		}
	};

	collect(BARE_PLC);
	collect(openEnded ? BARE_WEB_OPEN : BARE_WEB);

	return found;
};

const linkMatches = (text: string): InlineChipMatch[] => {
	return findAutolinks(text)
		.filter(
			(link) =>
				/\s/.test(text[link.end] ?? "") &&
				!link.uri.includes(OBJECT_REPLACEMENT) &&
				text.slice(link.start - 2, link.start) !== "](" &&
				text[link.start - 1] !== "<",
		)
		.map((link) => ({
			kind: "link" as const,
			start: link.start,
			end: link.end,
			uri: link.uri,
		}));
};

const insideOpenCode = (text: string, at: number) => {
	const lineStart = text.lastIndexOf("\n", at - 1) + 1;
	const ticks = text.slice(lineStart, at).match(/`/g)?.length ?? 0;

	return ticks % 2 === 1;
};

export const findInlineChips = (
	text: string,
	options: FindOptions = {},
): InlineChipMatch[] => {
	const candidates = [
		...didMatches(text, options.openEnded ?? false),
		...(options.links ? linkMatches(text) : []),
	].sort((a, b) => a.start - b.start);

	const accepted: InlineChipMatch[] = [];

	for (const match of candidates) {
		const previous = accepted[accepted.length - 1];

		if (previous && match.start < previous.end) continue;
		if (isEscapedBefore(text, match.start)) continue;
		if (codeContextAt(text, match.start + 1)) continue;
		if (insideOpenCode(text, match.start)) continue;

		accepted.push(match);
	}

	return accepted;
};

const memberChipAttrs = (did: string, member: MemberSuggestion | undefined) => {
	return {
		id: did,
		label: member?.name || did,
		handle: member?.handle ?? null,
		avatar: member?.avatarSrc ?? null,
		type: "member" as const,
	};
};

const changedRanges = (transactions: readonly Transaction[]) => {
	let ranges: Array<[number, number]> = [];

	for (const transaction of transactions) {
		for (const map of transaction.mapping.maps) {
			ranges = ranges.map(([from, to]) => [map.map(from, -1), map.map(to, 1)]);

			map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
				ranges.push([newStart, newEnd]);
			});
		}
	}

	return ranges;
};

const placeholderLabel = (match: LinkMatch) => {
	return match.channelId ?? match.uri;
};

export const resolveLinkChip = (editor: Editor, match: LinkMatch) => {
	if (match.chip || !match.resolve) return;

	const id = placeholderLabel(match);

	void match.resolve().then((resolved) => {
		if (!resolved || editor.isDestroyed) return;

		const mention = editor.state.schema.nodes.mention;
		const tr = editor.state.tr;

		editor.state.doc.descendants((node, pos) => {
			if (
				node.type === mention &&
				node.attrs.id === id &&
				node.attrs.label === id
			) {
				tr.setNodeMarkup(pos, undefined, linkChipAttrs(match, resolved));
			}
		});

		if (tr.docChanged) editor.view.dispatch(tr);
	});
};

const resolveDidChip = (
	editor: Editor,
	did: string,
	resolveProfile: InlineChipsOptions["resolveProfile"],
) => {
	void resolveProfile(did)
		.then((profile) => {
			if (!profile || editor.isDestroyed) return;

			const mention = editor.state.schema.nodes.mention;
			const tr = editor.state.tr;

			editor.state.doc.descendants((node, pos) => {
				if (
					node.type === mention &&
					node.attrs.type === "member" &&
					node.attrs.id === did &&
					node.attrs.label === did
				) {
					tr.setNodeMarkup(pos, undefined, memberChipAttrs(did, profile));
				}
			});

			if (tr.docChanged) editor.view.dispatch(tr);
		})
		.catch(() => undefined);
};

export const InlineChips = Extension.create<InlineChipsOptions>({
	name: "inlineChips",
	addOptions() {
		return {
			resolveMember: () => undefined,
			resolveProfile: async () => undefined,
			matchLink: () => null,
			plainPaste: () => false,
		};
	},
	addProseMirrorPlugins() {
		const options = this.options;
		const editor = this.editor;

		return [
			new Plugin({
				appendTransaction: (transactions, _oldState, state) => {
					if (!transactions.some((transaction) => transaction.docChanged)) {
						return null;
					}

					const pasted = transactions.some(
						(transaction) => transaction.getMeta("uiEvent") === "paste",
					);

					if (pasted && options.plainPaste()) return null;

					const mention = state.schema.nodes.mention;

					if (!mention) return null;

					const ranges = changedRanges(transactions);
					const { text, positions } = projectDoc(state.doc);

					const touched = (match: InlineChipMatch) => {
						const from = positions[match.start];
						const to = positions[match.end] ?? from;

						return ranges.some(([start, end]) => start <= to && end >= from);
					};

					const matches = findInlineChips(text, { links: true })
						.filter(touched)
						.reverse();

					const tr = state.tr;
					const pending: LinkMatch[] = [];
					const unknown = new Set<string>();

					for (const match of matches) {
						const from = positions[match.start];
						const to = positions[match.end - 1] + 1;

						const link =
							match.kind === "link" ? options.matchLink(match.uri) : null;

						if (match.kind === "link" && !link) continue;

						const member =
							match.kind === "did"
								? options.resolveMember(match.did)
								: undefined;

						const attrs =
							match.kind === "did"
								? memberChipAttrs(match.did, member)
								: linkChipAttrs(link as LinkMatch);

						tr.replaceWith(from, to, mention.create(attrs));

						if (link) pending.push(link);

						if (match.kind === "did" && !member) unknown.add(match.did);
					}

					if (!tr.docChanged) return null;

					queueMicrotask(() => {
						for (const link of pending) resolveLinkChip(editor, link);

						for (const did of unknown) {
							resolveDidChip(editor, did, options.resolveProfile);
						}
					});

					return tr;
				},
			}),
		];
	},
});
