import type { Editor, Range } from "@tiptap/core";
import type { MentionNodeAttrs } from "@tiptap/extension-mention";
import type {
	SuggestionKeyDownProps,
	SuggestionOptions,
	SuggestionProps,
} from "@tiptap/suggestion";
import { searchEmojis } from "../../utils/emoji-data";
import { foldText } from "../../utils/fold-text";
import { codeContextAtPos } from "./block-projection";
import { customEmojiAttrs } from "./custom-emoji";
import { isEscapedBefore } from "./inline-chips";
import type {
	BridgedSuggestion,
	ChannelSuggestion,
	CustomEmojiSuggestion,
	MemberSuggestion,
	RichEditorSources,
	RoleSuggestion,
} from "./types";

export type SuggestionTrigger = "@" | "#" | ":";

export type SuggestionItem =
	| { kind: "member"; member: MemberSuggestion }
	| { kind: "bridged"; person: BridgedSuggestion }
	| { kind: "role"; role: RoleSuggestion }
	| { kind: "channel"; channel: ChannelSuggestion }
	| { kind: "customEmoji"; emoji: CustomEmojiSuggestion }
	| { kind: "emoji"; emoji: string; name: string }
	| { kind: "time" };

export type SuggestionSession = {
	trigger: SuggestionTrigger;
	query: string;
	items: SuggestionItem[];
	editor: Editor;
	range: Range;
	command: (attrs: Record<string, unknown>) => void;
};

export type SuggestionController = {
	start: (session: SuggestionSession) => void;
	update: (session: SuggestionSession) => void;
	keyDown: (event: KeyboardEvent) => boolean;
	exit: () => void;
};

const EMOJI_LIMIT = 10;
export const EMOJI_MIN_QUERY = 2;
const MEMBER_LIMIT = 6;
const ROLE_LIMIT = 3;
const BRIDGED_LIMIT = 3;
const CHANNEL_LIMIT = 10;

const KIND_RANK: Record<SuggestionItem["kind"], number> = {
	member: 0,
	bridged: 1,
	role: 2,
	channel: 3,
	customEmoji: 3,
	emoji: 3,
	time: 4,
};

const sortSuggestions = (items: ReadonlyArray<SuggestionItem>) => {
	return [...items].sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind]);
};

const matchScore = (name: string, needle: string) => {
	if (name.startsWith(needle)) return 0;
	if (name.includes(needle)) return 1;

	return undefined;
};

const rankByName = <T>(
	candidates: ReadonlyArray<T>,
	getName: (candidate: T) => string,
	needle: string,
	limit: number,
): T[] => {
	const scored: { candidate: T; score: number }[] = [];

	for (const candidate of candidates) {
		const score = matchScore(foldText(getName(candidate)), needle);

		if (score !== undefined) scored.push({ candidate, score });
	}

	return scored
		.sort((a, b) => a.score - b.score)
		.slice(0, limit)
		.map(({ candidate }) => candidate);
};

export const suggestionAttrs = (
	item: SuggestionItem,
): Record<string, unknown> | null => {
	switch (item.kind) {
		case "member":
			return {
				id: item.member.did,
				label: item.member.name,
				handle: item.member.handle ?? null,
				avatar: item.member.avatarSrc ?? null,
				type: "member",
			};
		case "bridged":
			return {
				id: item.person.remoteId,
				label: item.person.name,
				avatar: item.person.avatarSrc ?? null,
				registration: item.person.registration,
				platform: item.person.platform,
				type: "bridged",
			};
		case "role":
			return {
				id: item.role.id,
				label: item.role.name,
				color: item.role.color ?? null,
				type: "role",
			};
		case "channel":
			return {
				id: item.channel.id,
				label: item.channel.name,
				category: item.channel.parentName ?? item.channel.categoryLabel ?? null,
				uri: item.channel.uri ?? null,
				type: "channel",
			};
		case "customEmoji":
			return customEmojiAttrs(item.emoji);
		case "emoji":
			return { label: item.emoji, type: "emoji" };
		case "time":
			return null;
	}
};

const TRIGGER_PREFIXES = [" ", "\\\\"];

const escapedPickText = (item: SuggestionItem): string | null => {
	switch (item.kind) {
		case "member":
			return item.member.did;
		case "bridged":
			return item.person.remoteId;
		case "role":
			return item.role.id;
		case "channel":
			return item.channel.spaceUri ?? item.channel.uri ?? item.channel.id;
		case "customEmoji":
			return `:${item.emoji.name}:`;
		case "emoji":
			return `:${item.name}:`;
		case "time":
			return null;
	}
};

const escapedTriggerRange = (editor: Editor, range: Range) => {
	const $from = editor.state.doc.resolve(range.from);

	const before = $from.parent.textBetween(
		0,
		$from.parentOffset,
		undefined,
		"\uFFFC",
	);

	if (!isEscapedBefore(before, before.length)) return null;

	return { from: range.from - 1, to: range.to };
};

export const insertEscapedPick = (
	session: SuggestionSession,
	item: SuggestionItem,
) => {
	const escaped = escapedTriggerRange(session.editor, session.range);
	const text = escaped ? escapedPickText(item) : null;

	if (!escaped || text === null) return false;

	const keepsBackslash =
		item.kind === "emoji" ||
		item.kind === "customEmoji" ||
		item.kind === "channel";

	session.editor
		.chain()
		.focus()
		.insertContentAt(keepsBackslash ? session.range : escaped, text)
		.run();

	return true;
};

const allowOutsideCode: NonNullable<
	SuggestionOptions<SuggestionItem, MentionNodeAttrs>["allow"]
> = ({ state, range }) => {
	const $from = state.doc.resolve(range.from);

	if (!$from.parent.type.contentMatch.matchType(state.schema.nodes.mention)) {
		return false;
	}

	return codeContextAtPos(state.doc, range.from) === null;
};

const insertChip = (editor: Editor, range: Range, attrs: MentionNodeAttrs) => {
	editor
		.chain()
		.focus()
		.insertContentAt(range, [
			{ type: "mention", attrs },
			{ type: "text", text: " " },
		])
		.run();
};

const insertEmojiText = (editor: Editor, range: Range, emoji: string) => {
	editor.chain().focus().insertContentAt(range, `${emoji} `).run();
};

const renderer = (
	trigger: SuggestionTrigger,
	controller: SuggestionController,
) => {
	return () => {
		const toSession = (
			props: SuggestionProps<SuggestionItem, MentionNodeAttrs>,
		): SuggestionSession => {
			return {
				trigger,
				query: props.query,
				items: sortSuggestions(props.items),
				editor: props.editor,
				range: props.range,
				command: (attrs) => props.command(attrs as unknown as MentionNodeAttrs),
			};
		};

		return {
			onStart: (props: SuggestionProps<SuggestionItem, MentionNodeAttrs>) =>
				controller.start(toSession(props)),
			onUpdate: (props: SuggestionProps<SuggestionItem, MentionNodeAttrs>) =>
				controller.update(toSession(props)),
			onKeyDown: (props: SuggestionKeyDownProps) =>
				controller.keyDown(props.event),
			onExit: () => controller.exit(),
		};
	};
};

export const buildSuggestions = (
	sources: () => RichEditorSources,
	controller: SuggestionController,
): Omit<SuggestionOptions<SuggestionItem, MentionNodeAttrs>, "editor">[] => {
	return [
		{
			char: "@",
			items: ({ query }) => {
				const source = sources();
				const folded = foldText(query);

				const members: SuggestionItem[] = (
					source.searchMembers?.(query, MEMBER_LIMIT) ?? []
				).map((member) => ({ kind: "member", member }));

				const bridged: SuggestionItem[] = (
					source.searchBridged?.(query, BRIDGED_LIMIT) ?? []
				).map((person) => ({ kind: "bridged", person }));

				const roles: SuggestionItem[] = rankByName(
					source.roles?.() ?? [],
					(role) => role.name,
					folded,
					ROLE_LIMIT,
				).map((role) => ({ kind: "role", role }));

				const time: SuggestionItem[] =
					source.timeShortcut !== false && "time".startsWith(folded)
						? [{ kind: "time" }]
						: [];

				return [...members, ...bridged, ...roles, ...time];
			},
			render: renderer("@", controller),
			command: ({ editor, range, props }) => insertChip(editor, range, props),
			allow: allowOutsideCode,
			allowedPrefixes: TRIGGER_PREFIXES,
		},
		{
			char: "#",
			items: ({ query }) => {
				const folded = foldText(query);

				return rankByName(
					sources().channels?.() ?? [],
					(channel) => channel.name,
					folded,
					CHANNEL_LIMIT,
				).map((channel) => ({ kind: "channel", channel }));
			},
			render: renderer("#", controller),
			command: ({ editor, range, props }) => insertChip(editor, range, props),
			allow: allowOutsideCode,
			allowedPrefixes: TRIGGER_PREFIXES,
		},
		{
			char: ":",
			items: ({ query }) => {
				if (query.length < EMOJI_MIN_QUERY) return [];

				const custom: SuggestionItem[] = (
					sources().searchCustomEmoji?.(query, EMOJI_LIMIT) ?? []
				)
					.slice(0, EMOJI_LIMIT)
					.map((emoji) => ({ kind: "customEmoji", emoji }));

				const unicode: SuggestionItem[] = searchEmojis(
					query,
					EMOJI_LIMIT - custom.length,
					sources().emojiUsage?.(),
				).map((match) => ({
					kind: "emoji",
					emoji: match.emoji,
					name: match.name,
				}));

				return [...custom, ...unicode];
			},
			render: renderer(":", controller),
			command: ({ editor, range, props }) => {
				if ((props as { type?: string }).type === "customEmoji") {
					if (props.id) sources().onEmojiPick?.(props.id);

					insertChip(editor, range, props);

					return;
				}

				const emoji = String(props.label ?? "");

				if (!emoji) return;

				sources().onEmojiPick?.(emoji);
				insertEmojiText(editor, range, emoji);
			},
			allow: allowOutsideCode,
			allowedPrefixes: TRIGGER_PREFIXES,
		},
	];
};
