import { parseMarkdown } from "@colibri-social/lib";
import { CodeIcon } from "@solar-icons/solid/bold/code";
import { EyeClosedIcon } from "@solar-icons/solid/bold/eye-closed";
import { TextBoldIcon } from "@solar-icons/solid/bold/text-bold";
import { TextCrossIcon } from "@solar-icons/solid/bold/text-cross";
import { TextItalicIcon } from "@solar-icons/solid/bold/text-italic";
import { TextUnderlineIcon } from "@solar-icons/solid/bold/text-underline";
import { Editor, mergeAttributes } from "@tiptap/core";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Mention } from "@tiptap/extension-mention";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Text } from "@tiptap/extension-text";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	type JSX,
	on,
	onCleanup,
	onMount,
	Show,
	untrack,
} from "solid-js";
import { Portal } from "solid-js/web";
import { cx } from "../../utils/cx";
import { graphemes } from "../../utils/emoji";
import { appActive } from "../../utils/playback";
import {
	isWebUrl,
	MARKDOWN_LINK_POLICY,
} from "../../utils/rich-text/link-safety";
import { sameRichText } from "../../utils/rich-text/same-rich-text";
import { utf8Length } from "../../utils/text-length";
import {
	restartNativeTouchKeyboard,
	swapTouchKeyboardFocus,
	touchKeyboardHidden,
} from "../../utils/touch-keyboard";
import { MESSAGE_LINE_HEIGHT } from "../../utils/typography";
import { mentionChipClass, timeChipClass } from "../Badge/Badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "../Tooltip/Tooltip";
import { isAppleWebKit } from "./apple-webkit";
import { codeContextAtPos } from "./block-projection";
import { BoundaryArrows } from "./boundary-arrows";
import { pastedLinkMarkdown, readClipboardFacets } from "./clipboard-facets";
import { useRichEditorSources } from "./context";
import { customEmojiAttrs } from "./custom-emoji";
import {
	activeFormats,
	codePasteTransaction,
	dropEmptyListMarker,
	emojiForShortcode,
	extractFiles,
	type FormatKind,
	fragmentToMarkdown,
	handleListContinuation,
	handleListIndent,
	handleListMarkerDelete,
	handleQuoteContinuation,
	OrderedListAutoNumber,
	ShortcodeEmoji,
	toggleFormat,
	wrapSelectionAsMarkdownLink,
	writeSelectionToClipboard,
} from "./editor-commands";
import {
	facetsToProseMirror,
	flattenLegacyEmoji,
	linkChipAttrs,
} from "./facets-to-prosemirror";
import { InlineChips, resolveLinkChip } from "./inline-chips";
import { LineBlocks } from "./line-blocks";
import { MarkdownDecorations } from "./markdown-decorations";
import { proseMirrorToFacets } from "./prosemirror-to-facets";
import { SuggestionList, suggestionOptionId } from "./SuggestionPanel";
import {
	buildSuggestions,
	EMOJI_MIN_QUERY,
	insertEscapedPick,
	type SuggestionController,
	type SuggestionSession,
	suggestionAttrs,
} from "./suggestions";
import { TimePicker } from "./TimePicker";
import type {
	CustomEmojiSuggestion,
	LinkMatch,
	RichEditorSources,
	RichText,
	TimeAttrs,
} from "./types";

export type RichEditorPlatform = "mobile" | "desktop";

export type EditorJSON = ReturnType<Editor["getJSON"]>;

export type RichEditorInsertOptions = {
	focus?: boolean;
};

export type RichEditorHandle = {
	focus: (position?: "start" | "end" | null) => void;
	focusAt: (x: number, y: number) => void;
	blur: () => void;
	clear: () => void;
	isEmpty: () => boolean;
	getValue: () => RichText;
	setValue: (value: RichText | string) => void;
	getJSON: () => EditorJSON | undefined;
	setJSON: (json: EditorJSON) => void;
	insertText: (text: string, options?: RichEditorInsertOptions) => void;
	insertCustomEmoji: (
		emoji: CustomEmojiSuggestion,
		options?: RichEditorInsertOptions,
	) => void;
	deleteBackward: () => void;
	submit: () => void;
	element: () => HTMLElement | undefined;
};

export type RichEditorProps = {
	platform?: RichEditorPlatform;
	placeholder?: string;
	"aria-label"?: string;
	initialValue?: RichText | string;
	submitOnEnter?: boolean;
	onSubmit?: (
		value: RichText,
	) => boolean | undefined | Promise<boolean | undefined>;
	canSubmit?: (value: RichText) => boolean;
	onChange?: (value: RichText) => void;
	onUserInput?: (value: RichText) => void;
	onEscape?: () => void;
	onEditorKeyDown?: (event: KeyboardEvent) => void;
	onEditLast?: () => boolean;
	onPasteFiles?: (files: File[]) => void;
	pasteAsFileOver?: number;
	maxLength?: number;
	maxLines?: number;
	lineHeight?: number;
	disabled?: boolean;
	autofocus?: boolean;
	sources?: RichEditorSources;
	ref?: (handle: RichEditorHandle) => void;
	suggestionsClass?: string;
	anchorSuggestionsToParent?: boolean;
	class?: string;
};

export const DEFAULT_LINE_HEIGHT = MESSAGE_LINE_HEIGHT;
const DEFAULT_MAX_LINES = 8;
const BUBBLE_GAP = 8;
const VIEWPORT_GAP = 8;
const LONG_PASTE_FILE_NAME = "message.txt";
const USER_INPUT_WINDOW_MS = 1_000;

const EMPTY_VALUE: RichText = { text: "", facets: [] };

const FORMAT_ACTIONS: Array<{
	kind: FormatKind;
	label: string;
	shortcut?: string;
	icon: () => JSX.Element;
}> = [
	{ kind: "bold", label: "Bold", shortcut: "B", icon: () => <TextBoldIcon /> },
	{
		kind: "italic",
		label: "Italic",
		shortcut: "I",
		icon: () => <TextItalicIcon />,
	},
	{
		kind: "underline",
		label: "Underline",
		shortcut: "U",
		icon: () => <TextUnderlineIcon />,
	},
	{
		kind: "strikethrough",
		label: "Strikethrough",
		shortcut: "S",
		icon: () => <TextCrossIcon />,
	},
	{ kind: "code", label: "Code", icon: () => <CodeIcon /> },
	{ kind: "spoiler", label: "Spoiler", icon: () => <EyeClosedIcon /> },
];

const isMac = () => {
	return (
		typeof navigator !== "undefined" &&
		/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
	);
};

const hasCoarsePointer = () => {
	return (
		typeof window !== "undefined" &&
		typeof window.matchMedia === "function" &&
		window.matchMedia("(pointer: coarse)").matches
	);
};

const toDoc = (value: RichText | string, sources: RichEditorSources) => {
	return typeof value === "string"
		? facetsToProseMirror(value, [], sources)
		: facetsToProseMirror(
				value.text,
				value.facets,
				sources,
				value.suppressedEmbeds,
			);
};

const chipPrefix = (attrs: Record<string, unknown>) => {
	const prefix: unknown[] = [];

	if (typeof attrs.community === "string" && attrs.community) {
		prefix.push(
			typeof attrs.avatar === "string" && attrs.avatar
				? [
						"img",
						{
							src: attrs.avatar,
							alt: "",
							class:
								"mr-0.5 inline-block size-[0.95em] rounded-[2px] object-cover align-[-0.15em]",
						},
					]
				: ["span", { class: "opacity-70" }, attrs.community],
			["span", { class: "mx-0.5 opacity-60", "aria-hidden": "true" }, "›"],
		);
	} else if (typeof attrs.category === "string" && attrs.category) {
		prefix.push(
			["span", { class: "opacity-70" }, attrs.category],
			["span", { class: "mx-0.5 opacity-60", "aria-hidden": "true" }, "›"],
		);
	}

	return prefix;
};

const mentionChipSpec = (
	attrs: Record<string, unknown>,
	HTMLAttributes: Record<string, unknown>,
) => {
	const type = String(attrs.type ?? "member");
	const label = String(attrs.label ?? attrs.handle ?? "");

	const base = {
		"data-mention-type": type,
		"data-id": attrs.id ?? undefined,
	};

	if (type === "role") {
		const color = typeof attrs.color === "string" ? attrs.color : undefined;

		return [
			"span",
			mergeAttributes(HTMLAttributes, base, {
				class: mentionChipClass("role"),
				style: `--mention-color: ${color ?? "currentColor"}`,
			}),
			`@${label}`,
		];
	}

	if (type === "time") {
		return [
			"span",
			mergeAttributes(HTMLAttributes, base, {
				class: timeChipClass,
				title: typeof attrs.datetime === "string" ? attrs.datetime : undefined,
			}),
			label,
		];
	}

	if (type === "channel") {
		return [
			"span",
			mergeAttributes(HTMLAttributes, base, {
				class: mentionChipClass("user"),
			}),
			...chipPrefix(attrs),
			`#${label}`,
		];
	}

	if (type === "link") {
		return [
			"span",
			mergeAttributes(HTMLAttributes, base, {
				class: mentionChipClass("user"),
				title: typeof attrs.uri === "string" ? attrs.uri : undefined,
			}),
			...chipPrefix(attrs),
			label,
		];
	}

	if (type === "emoji") {
		return ["span", mergeAttributes(HTMLAttributes, base), label];
	}

	if (type === "customEmoji") {
		const name = typeof attrs.name === "string" ? attrs.name : label;
		const src = typeof attrs.avatar === "string" ? attrs.avatar : "";
		const alt = typeof attrs.alt === "string" && attrs.alt ? attrs.alt : label;

		if (!src) return ["span", mergeAttributes(HTMLAttributes, base), label];

		return [
			"span",
			mergeAttributes(HTMLAttributes, base, {
				"data-custom-emoji": name,
				title: `:${name}:`,
				class: "inline-block align-text-bottom",
			}),
			[
				"img",
				{
					src,
					alt,
					draggable: "false",
					class: "emoji-shadow inline-block size-[1.375em] object-contain",
				},
			],
		];
	}

	return [
		"span",
		mergeAttributes(HTMLAttributes, base, {
			class: mentionChipClass(type === "bridged" ? "bridged" : "user"),
		}),
		`@${label}`,
	];
};

const mentionText = (attrs: Record<string, unknown>) => {
	const { type, label, handle } = attrs;

	if (type === "member") return `@${label ?? handle}`;
	if (type === "channel") return `#${label}`;
	if (type === "role" || type === "bridged") return `@${label}`;
	if (type === "link") return String(attrs.uri ?? label ?? "");

	return String(label ?? "");
};

export const RichEditor = (props: RichEditorProps) => {
	const contextSources = useRichEditorSources();

	const sources = (): RichEditorSources => {
		return {
			...contextSources,
			...props.sources,
		};
	};

	const platform = () => {
		return props.platform ?? "mobile";
	};

	const submitOnEnter = () => {
		return props.submitOnEnter ?? platform() === "desktop";
	};

	const lineHeight = () => {
		return props.lineHeight ?? DEFAULT_LINE_HEIGHT;
	};

	const listId = `rich-editor-suggestions-${createUniqueId()}`;

	let host!: HTMLDivElement;
	let bubble: HTMLDivElement | undefined;
	let plainPasteRequested = false;
	let lastPastePlain = false;
	let userInputAt = 0;

	const noteUserInput = () => {
		userInputAt = Date.now();

		return false;
	};

	const [editor, setEditor] = createSignal<Editor>();
	const [revision, setRevision] = createSignal(0);
	const [focused, setFocused] = createSignal(false);
	const [session, setSession] = createSignal<SuggestionSession | null>(null);
	const [activeIndex, setActiveIndex] = createSignal(0);
	const [dismissed, setDismissed] = createSignal(false);
	const [timeMode, setTimeMode] = createSignal(false);

	const [bubbleAt, setBubbleAt] = createSignal<{
		left: number;
		top: number;
		below: boolean;
	} | null>(null);

	const [formats, setFormats] = createSignal<Set<FormatKind>>(new Set());

	const value = createMemo<RichText>(
		() => {
			revision();

			const instance = editor();

			if (!instance || instance.isDestroyed) return EMPTY_VALUE;

			return proseMirrorToFacets(instance.getJSON());
		},
		EMPTY_VALUE,
		{ equals: sameRichText },
	);

	const empty = createMemo(() => {
		revision();

		return editor()?.isEmpty ?? true;
	});

	const suggestionVisible = () => {
		const current = session();

		if (!current || dismissed()) return false;
		if (timeMode()) return true;

		return current.trigger !== ":" || current.query.length >= EMOJI_MIN_QUERY;
	};

	const selectSuggestion = (index: number) => {
		const current = session();
		const item = current?.items[index];

		if (!current || !item) return;

		if (insertEscapedPick(current, item)) return;

		if (item.kind === "time") {
			setTimeMode(true);

			return;
		}

		const attrs = suggestionAttrs(item);

		if (attrs) current.command(attrs);
	};

	const controller: SuggestionController = {
		start: (next) => {
			setDismissed(false);
			setTimeMode(false);
			setActiveIndex(0);
			setSession(next);
		},
		update: (next) => {
			const previous = session();

			if (!previous || previous.query !== next.query) setActiveIndex(0);

			setSession(next);
		},
		keyDown: (event) => {
			if (timeMode() || !suggestionVisible()) return false;

			const current = session();

			if (!current) return false;

			if (event.key === "Escape") {
				setDismissed(true);

				return true;
			}

			const count = current.items.length;

			if (count === 0) return false;

			if (event.key === "ArrowDown") {
				setActiveIndex((index) => (index + 1) % count);

				return true;
			}

			if (event.key === "ArrowUp") {
				setActiveIndex((index) => (index - 1 + count) % count);

				return true;
			}

			if (
				(event.key === "Enter" || event.key === "Tab") &&
				!event.isComposing
			) {
				if (event.shiftKey && event.key === "Enter") return false;

				selectSuggestion(Math.min(activeIndex(), count - 1));

				return true;
			}

			return false;
		},
		exit: () => {
			setSession(null);
			setTimeMode(false);
			setDismissed(false);
		},
	};

	const pickTime = (attrs: TimeAttrs) => {
		const current = session();

		if (!current) return;

		current.command(attrs);
		setTimeMode(false);
	};

	const cancelTime = () => {
		const current = session();

		setTimeMode(false);

		if (!current) return;

		current.editor.chain().focus().deleteRange(current.range).run();
	};

	const dismissTime = () => {
		setTimeMode(false);
		setDismissed(true);
	};

	const canSubmit = (current: RichText) => {
		if (props.canSubmit) return props.canSubmit(current);
		if (current.text.trim().length === 0) return false;

		return (
			props.maxLength === undefined ||
			utf8Length(current.text) <= props.maxLength
		);
	};

	const restartTouchKeyboard = (instance: Editor) => {
		if (!hasCoarsePointer() || !instance.view.hasFocus()) return;
		if (touchKeyboardHidden()) return;
		if (restartNativeTouchKeyboard()) return;

		swapTouchKeyboardFocus(() => instance.view.focus());
	};

	const submit = () => {
		const instance = editor();

		if (!instance || instance.isDestroyed || props.disabled) return;

		const json = instance.getJSON();
		const current = proseMirrorToFacets(json);

		if (!canSubmit(current)) return;

		instance.commands.clearContent(true);
		restartTouchKeyboard(instance);

		const restore = () => {
			if (instance.isDestroyed || !instance.isEmpty) return;

			instance.commands.setContent(json, { emitUpdate: true });
		};

		let result: ReturnType<NonNullable<RichEditorProps["onSubmit"]>>;

		try {
			result = props.onSubmit?.(current);
		} catch {
			restore();

			return;
		}

		Promise.resolve(result).then((accepted) => {
			if (accepted === false) restore();
		}, restore);
	};

	const longPasteFile = (text: string) => {
		const limit = props.pasteAsFileOver;

		if (!props.onPasteFiles || limit === undefined) return undefined;
		if (utf8Length(text) <= limit) return undefined;

		return new File([text], LONG_PASTE_FILE_NAME, { type: "text/plain" });
	};

	const insertParsedText = (instance: Editor, text: string, focus = true) => {
		const parsed = parseMarkdown(text, [], {
			...MARKDOWN_LINK_POLICY,
			autolink: true,
		});

		const { content } = facetsToProseMirror(
			parsed.text,
			parsed.facets,
			sources(),
			parsed.suppressedEmbeds,
		);

		const inline =
			content.length === 1 && content[0]?.type === "paragraph"
				? (content[0].content ?? [])
				: content;

		const chain = instance.chain();

		if (focus) chain.focus();

		chain.insertContent(inline).run();
	};

	const updateBubble = () => {
		const instance = editor();

		if (
			platform() !== "desktop" ||
			!instance ||
			instance.isDestroyed ||
			!instance.isFocused
		) {
			setBubbleAt(null);

			return;
		}

		const { selection } = instance.state;

		if (selection.empty) {
			setBubbleAt(null);

			return;
		}

		if (codeContextAtPos(instance.state.doc, selection.from) === "codeblock") {
			setBubbleAt(null);

			return;
		}

		const start = instance.view.coordsAtPos(selection.from);
		const end = instance.view.coordsAtPos(selection.to, -1);
		const below = start.top < 56;
		const left = Math.max(VIEWPORT_GAP, Math.min(start.left, end.left));

		setBubbleAt({
			left,
			top: below ? end.bottom + BUBBLE_GAP : start.top - BUBBLE_GAP,
			below,
		});

		setFormats(activeFormats(instance));
	};

	onMount(() => {
		const initial = untrack(() =>
			props.initialValue === undefined
				? undefined
				: toDoc(props.initialValue, sources()),
		);

		const instance = new Editor({
			element: host,
			content: initial,
			editable: !untrack(() => props.disabled),
			extensions: [
				Document.extend({
					addKeyboardShortcuts() {
						return {
							Enter: () => {
								if (this.editor.view.composing) return false;

								const { doc, selection } = this.editor.state;

								if (
									codeContextAtPos(doc, selection.$from.pos) === "codeblock"
								) {
									return this.editor.commands.splitBlock();
								}

								if (!submitOnEnter()) {
									if (handleQuoteContinuation(this.editor)) return true;
									if (handleListContinuation(this.editor)) return true;

									return this.editor.commands.splitBlock();
								}

								submit();

								return true;
							},
							Escape: () => {
								if (!props.onEscape) return false;

								props.onEscape();

								return true;
							},
							Delete: () => handleListMarkerDelete(this.editor),
							Tab: () => handleListIndent(this.editor, false),
							"Shift-Tab": () => handleListIndent(this.editor, true),
							"Mod-b": () => {
								toggleFormat(this.editor, "bold");

								return true;
							},
							"Mod-i": () => {
								toggleFormat(this.editor, "italic");

								return true;
							},
							"Mod-u": () => {
								toggleFormat(this.editor, "underline");

								return true;
							},
							"Mod-s": () => {
								toggleFormat(this.editor, "strikethrough");

								return true;
							},
							"Mod-a": () => this.editor.isEmpty,
							ArrowUp: () => {
								if (!this.editor.isEmpty || !props.onEditLast) return false;

								return props.onEditLast();
							},
						};
					},
				}),
				Text,
				Paragraph,
				HardBreak.extend({
					addKeyboardShortcuts() {
						return {
							"Shift-Enter": () => {
								if (handleQuoteContinuation(this.editor)) return true;
								if (handleListContinuation(this.editor)) return true;

								return this.editor.commands.splitBlock();
							},
							"Mod-Enter": () => this.editor.commands.splitBlock(),
						};
					},
				}).configure({ keepMarks: false }),
				LineBlocks,
				BoundaryArrows,
				MarkdownDecorations.configure({
					highlightCode: () => sources().highlightCode,
				}),
				OrderedListAutoNumber,
				ShortcodeEmoji.configure({
					customEmoji: (name) => sources().customEmojiByName?.(name),
					onEmojiPick: (emoji) => sources().onEmojiPick?.(emoji),
				}),
				UndoRedo,
				InlineChips.configure({
					resolveMember: (did) => sources().resolveMember?.(did),
					resolveProfile: async (did) => sources().resolveProfile?.(did),
					matchLink: (uri) => sources().matchLink?.(uri) ?? null,
					plainPaste: () => lastPastePlain,
				}),
				Mention.configure({
					HTMLAttributes: { "data-type": "mention" },
					suggestions: buildSuggestions(sources, controller),
				}).extend({
					addAttributes() {
						return {
							id: { default: null },
							label: { default: null },
							handle: { default: null },
							avatar: { default: null },
							community: { default: null },
							category: { default: null },
							uri: { default: null },
							color: { default: null },
							type: { default: "member" },
							datetime: { default: null },
							style: { default: null },
							registration: { default: null },
							platform: { default: null },
							name: { default: null },
							alt: { default: null },
							cid: { default: null },
						};
					},
					renderText({ node }) {
						return mentionText(node.attrs);
					},
					renderHTML({ node, HTMLAttributes }) {
						return mentionChipSpec(node.attrs, HTMLAttributes) as never;
					},
				}),
				Placeholder.configure({
					placeholder: () => props.placeholder ?? "",
				}),
			],
			editorProps: {
				attributes: {
					role: "textbox",
					"aria-multiline": "true",
					"aria-autocomplete": "list",
					spellcheck: "true",
					class: "outline-none",
				},
				clipboardTextSerializer: (slice) => fragmentToMarkdown(slice.content),
				handleDOMEvents: {
					keydown: (_view, event) => {
						noteUserInput();

						if (
							props.onEditorKeyDown &&
							!suggestionVisible() &&
							!event.defaultPrevented
						) {
							props.onEditorKeyDown(event);

							if (event.defaultPrevented) return true;
						}

						if (event.key === "v" || event.key === "V") {
							plainPasteRequested =
								event.shiftKey && (event.metaKey || event.ctrlKey);
						}

						if (event.key === "s" && (event.ctrlKey || event.metaKey)) {
							event.preventDefault();
						}

						return false;
					},
					copy: (view, event) => writeSelectionToClipboard(view, event),
					cut: (view, event) => {
						if (!writeSelectionToClipboard(view, event)) return false;

						view.dispatch(view.state.tr.deleteSelection());

						return true;
					},
					paste: noteUserInput,
					drop: noteUserInput,
					compositionend: noteUserInput,
					beforeinput: (_view, event) => {
						noteUserInput();

						if (!props.onPasteFiles) return false;

						const input = event as InputEvent;

						if (
							input.inputType !== "insertFromPaste" &&
							input.inputType !== "insertReplacementText"
						) {
							return false;
						}

						const files = extractFiles(input.dataTransfer);

						if (files.length > 0) {
							props.onPasteFiles(files);
							event.preventDefault();

							return true;
						}

						if (input.inputType !== "insertFromPaste") return false;

						const file = longPasteFile(
							input.dataTransfer?.getData("text/plain") ?? "",
						);

						if (!file) return false;

						props.onPasteFiles([file]);
						event.preventDefault();

						return true;
					},
				},
				handlePaste: (view, event) => {
					const current = editor();

					if (!current || current.isDestroyed) return false;

					const data = event.clipboardData;

					if (props.onPasteFiles) {
						const files = extractFiles(data);

						if (files.length > 0) {
							props.onPasteFiles(files);

							return true;
						}
					}

					const plain = plainPasteRequested;

					plainPasteRequested = false;
					lastPastePlain = plain;

					const pastedText = data?.getData("text/plain") ?? "";
					const longPaste = longPasteFile(pastedText);

					if (longPaste) {
						props.onPasteFiles?.([longPaste]);

						return true;
					}

					const trimmed = pastedText.trim();

					if (
						!plain &&
						trimmed &&
						!/\s/.test(trimmed) &&
						isWebUrl(trimmed) &&
						!sources().matchLink?.(trimmed) &&
						wrapSelectionAsMarkdownLink(view, trimmed)
					) {
						return true;
					}

					const insertPlainLine = () => {
						if (
							!pastedText ||
							pastedText.includes("\n") ||
							!data?.types.includes("text/html")
						) {
							return false;
						}

						view.dispatch(
							view.state.tr
								.insertText(pastedText)
								.setMeta("uiEvent", "paste")
								.scrollIntoView(),
						);

						return true;
					};

					if (codeContextAtPos(view.state.doc, view.state.selection.from)) {
						if (!pastedText.includes("\n")) return insertPlainLine();

						view.dispatch(codePasteTransaction(view.state, pastedText));

						return true;
					}

					dropEmptyListMarker(current, pastedText);

					const payload = plain
						? null
						: readClipboardFacets(data?.getData("text/html"));

					if (payload) {
						const { content } = facetsToProseMirror(
							payload.text,
							payload.facets,
							sources(),
						);

						const inline =
							content.length === 1 && content[0]?.type === "paragraph"
								? (content[0].content ?? [])
								: content;

						current.chain().focus().insertContent(inline).run();

						return true;
					}

					if (!plain && trimmed) {
						const match = sources().matchLink?.(trimmed);

						if (match) {
							insertLinkChip(current, match);

							return true;
						}
					}

					const linkMarkdown =
						!plain && !/\s/.test(trimmed) && isWebUrl(trimmed)
							? pastedLinkMarkdown(data?.getData("text/html"), trimmed)
							: null;

					if (linkMarkdown) {
						view.dispatch(
							view.state.tr
								.insertText(linkMarkdown)
								.setMeta("uiEvent", "paste")
								.scrollIntoView(),
						);

						return true;
					}

					if (!pastedText.includes("\n")) return insertPlainLine();

					insertParsedText(current, pastedText);

					return true;
				},
			},
		});

		const bump = () => {
			return setRevision((count) => count + 1);
		};

		const onUpdate = () => {
			const value = proseMirrorToFacets(instance.getJSON());

			props.onChange?.(value);

			if (Date.now() - userInputAt < USER_INPUT_WINDOW_MS) {
				props.onUserInput?.(value);
			}
		};

		const onFocus = () => {
			setFocused(true);
			updateBubble();
		};

		const onBlur = ({ event }: { event: FocusEvent }) => {
			if (
				bubble &&
				event.relatedTarget instanceof Node &&
				bubble.contains(event.relatedTarget)
			) {
				return;
			}

			setFocused(false);
			setBubbleAt(null);
		};

		instance.on("transaction", bump);
		instance.on("update", onUpdate);
		instance.on("selectionUpdate", updateBubble);
		instance.on("focus", onFocus);
		instance.on("blur", onBlur);
		setEditor(instance);

		if (untrack(() => props.autofocus)) {
			queueMicrotask(() => {
				if (instance.isDestroyed) return;

				instance.commands.focus("end");
				scheduleCaretRepaint(instance);
			});
		}

		const reposition = () => {
			if (bubbleAt()) updateBubble();
		};

		window.addEventListener("resize", reposition);
		host.addEventListener("scroll", reposition, true);

		onCleanup(() => {
			window.removeEventListener("resize", reposition);
			host.removeEventListener("scroll", reposition, true);
			instance.off("transaction", bump);
			instance.off("update", onUpdate);
			instance.off("selectionUpdate", updateBubble);
			instance.off("focus", onFocus);
			instance.off("blur", onBlur);
			instance.destroy();
			setEditor(undefined);
		});
	});

	const insertLinkChip = (instance: Editor, match: LinkMatch) => {
		const chip =
			match.chip ??
			(match.channelId
				? sources().resolveChannel?.(match.channelId)
				: undefined);

		const resolved = chip ? { ...match, chip } : match;

		instance
			.chain()
			.focus()
			.insertContent([
				{ type: "mention", attrs: linkChipAttrs(resolved) },
				{ type: "text", text: " " },
			])
			.run();

		resolveLinkChip(instance, resolved);
	};

	const repaintCaret = (instance: Editor) => {
		if (instance.isDestroyed || !instance.view.hasFocus()) return;
		if (!document.hasFocus()) return;

		window.getSelection()?.removeAllRanges();
		instance.view.focus();
	};

	let caretRepaintPending = false;

	const scheduleCaretRepaint = (instance: Editor) => {
		if (caretRepaintPending || !isAppleWebKit()) return;

		caretRepaintPending = true;

		requestAnimationFrame(() => {
			requestAnimationFrame(() => {
				caretRepaintPending = false;
				repaintCaret(instance);
			});
		});
	};

	createEffect(
		on(appActive, (active, previous) => {
			const instance = editor();

			if (!active || previous !== false || !instance) return;

			requestAnimationFrame(() => repaintCaret(instance));
		}),
	);

	createEffect(
		on(
			() => props.disabled,
			(disabled) => {
				const instance = editor();

				if (!instance) return;

				instance.setEditable(!disabled);
				scheduleCaretRepaint(instance);
			},
			{ defer: true },
		),
	);

	createEffect(
		on(
			() => props.placeholder,
			() => {
				const instance = editor();

				if (instance && !instance.isDestroyed) {
					instance.view.dispatch(
						instance.state.tr.setMeta("placeholder", true),
					);

					scheduleCaretRepaint(instance);
				}
			},
			{ defer: true },
		),
	);

	createEffect(() => {
		const instance = editor();

		if (!instance) return;

		const dom = instance.view.dom;
		const label = props["aria-label"] ?? props.placeholder;

		if (label) dom.setAttribute("aria-label", label);
		else dom.removeAttribute("aria-label");

		dom.setAttribute("enterkeyhint", submitOnEnter() ? "send" : "enter");

		if (props.disabled) dom.setAttribute("aria-disabled", "true");
		else dom.removeAttribute("aria-disabled");

		if (suggestionVisible() && !timeMode()) {
			dom.setAttribute("aria-controls", listId);

			const count = session()?.items.length ?? 0;

			if (count > 0) {
				dom.setAttribute(
					"aria-activedescendant",
					suggestionOptionId(listId, Math.min(activeIndex(), count - 1)),
				);
			} else {
				dom.removeAttribute("aria-activedescendant");
			}
		} else {
			dom.removeAttribute("aria-controls");
			dom.removeAttribute("aria-activedescendant");
		}
	});

	const handle: RichEditorHandle = {
		focus: (position = "end") => {
			const instance = editor();

			if (!instance) return;

			instance.commands.focus(position);
			scheduleCaretRepaint(instance);
		},
		focusAt: (x, y) => {
			const instance = editor();

			if (!instance) return;

			const rect = instance.view.dom.getBoundingClientRect();
			const left = Math.min(Math.max(x, rect.left + 1), rect.right - 1);
			const top = Math.min(Math.max(y, rect.top + 1), rect.bottom - 1);
			const hit = instance.view.posAtCoords({ left, top });

			if (hit) {
				instance.chain().focus().setTextSelection(hit.pos).run();
			} else {
				instance.commands.focus("end");
			}

			scheduleCaretRepaint(instance);
		},
		blur: () => editor()?.commands.blur(),
		clear: () => editor()?.commands.clearContent(true),
		isEmpty: () => empty(),
		getValue: () => value(),
		setValue: (next) => {
			const instance = editor();

			if (!instance) return;

			instance.commands.setContent(toDoc(next, sources()), {
				emitUpdate: false,
			});

			scheduleCaretRepaint(instance);
		},
		getJSON: () => editor()?.getJSON(),
		setJSON: (json) => {
			const instance = editor();

			if (!instance) return;

			instance.commands.setContent(
				flattenLegacyEmoji(json, emojiForShortcode),
				{
					emitUpdate: false,
				},
			);

			scheduleCaretRepaint(instance);
		},
		insertText: (text, options) => {
			const instance = editor();

			if (!instance) return;

			const focus = options?.focus ?? true;

			if (text.includes("\n")) {
				insertParsedText(instance, text, focus);

				return;
			}

			const chain = instance.chain();

			if (focus) chain.focus();

			chain.insertContent(text).run();
		},
		insertCustomEmoji: (emoji, options) => {
			const instance = editor();

			if (!instance) return;

			const chain = instance.chain();

			if (options?.focus ?? true) chain.focus();

			chain
				.insertContent({ type: "mention", attrs: customEmojiAttrs(emoji) })
				.run();
		},
		deleteBackward: () => {
			const instance = editor();

			if (!instance) return;

			const { empty, $from } = instance.state.selection;
			const before = $from.nodeBefore;

			if (!empty || !before) {
				instance.commands.first(({ commands }) => [
					() => commands.deleteSelection(),
					() => commands.joinBackward(),
				]);

				return;
			}

			const size = before.isText
				? (graphemes(before.text ?? "").at(-1)?.length ?? 0)
				: before.nodeSize;

			instance.commands.deleteRange({
				from: $from.pos - size,
				to: $from.pos,
			});
		},
		submit,
		element: () => editor()?.view.dom,
	};

	props.ref?.(handle);

	return (
		<div
			data-rich-editor=""
			data-platform={platform()}
			data-empty={empty() || undefined}
			data-focused={focused() || undefined}
			data-disabled={props.disabled || undefined}
			class={cx(
				"min-w-0 flex-1",
				!props.anchorSuggestionsToParent && "relative",
				props.class,
			)}
		>
			<div
				ref={host}
				class="overflow-y-auto overscroll-contain text-base text-foreground"
				style={{
					"line-height": `${lineHeight()}px`,
					"max-height": `${(props.maxLines ?? DEFAULT_MAX_LINES) * lineHeight()}px`,
				}}
			/>
			<Show when={suggestionVisible() && session()}>
				{(current) => (
					<div
						data-suggestions=""
						data-trigger={current().trigger}
						class={cx(
							"absolute inset-x-0 bottom-full z-30 mb-2 max-h-[min(20rem,45dvh)] overflow-x-hidden overflow-y-auto overscroll-contain rounded-control-lg border border-border bg-popover shadow-overlay",
							props.suggestionsClass,
						)}
					>
						<Show
							when={timeMode()}
							fallback={
								<SuggestionList
									id={listId}
									trigger={current().trigger}
									items={current().items}
									activeIndex={activeIndex}
									onActiveIndexChange={setActiveIndex}
									onSelect={selectSuggestion}
								/>
							}
						>
							<TimePicker
								onPick={pickTime}
								onCancel={cancelTime}
								onDismiss={dismissTime}
							/>
						</Show>
					</div>
				)}
			</Show>
			<Show when={bubbleAt()}>
				{(position) => (
					<Portal>
						<div
							ref={bubble}
							role="toolbar"
							aria-label="Formatting"
							data-format-bubble=""
							data-placement={position().below ? "below" : "above"}
							class="fixed z-50 flex w-fit items-center gap-0.5 rounded-control border border-border bg-popover p-0.5 shadow-overlay"
							style={{
								left: `${position().left}px`,
								top: `${position().top}px`,
								transform: position().below ? undefined : "translateY(-100%)",
							}}
							onPointerDown={(event) => event.preventDefault()}
						>
							<For each={FORMAT_ACTIONS}>
								{(action) => (
									<Tooltip>
										<TooltipTrigger
											as="button"
											type="button"
											aria-label={action.label}
											aria-pressed={formats().has(action.kind)}
											data-format={action.kind}
											onClick={() => {
												const instance = editor();

												if (!instance) return;

												toggleFormat(instance, action.kind);
												updateBubble();
											}}
											class={cx(
												"flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control-sm outline-none [&_svg]:size-5",
												"text-muted-foreground hover:bg-popover-highlight hover:text-foreground",
												"aria-pressed:bg-popover-highlight aria-pressed:text-foreground",
												"focus-ring-inset",
											)}
										>
											{action.icon()}
										</TooltipTrigger>
										<TooltipContent>
											{action.shortcut
												? `${action.label} (${isMac() ? "⌘" : "Ctrl+"}${action.shortcut})`
												: action.label}
										</TooltipContent>
									</Tooltip>
								)}
							</For>
						</div>
					</Portal>
				)}
			</Show>
		</div>
	);
};
