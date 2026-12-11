import { createEffect, onCleanup } from "solid-js";

export type TypeToFocusOptions = {
	listening: () => boolean;
	enabled: () => boolean;
	ownsKeystroke: () => boolean;
	focus: () => void;
	editor: () => HTMLElement | undefined;
	empty: () => boolean;
};

const EDITABLE =
	"input, textarea, select, [contenteditable]:not([contenteditable='false'])";

const INTERACTIVE = [
	"button",
	"a[href]",
	"summary",
	"[role='button']",
	"[role='link']",
	"[role='checkbox']",
	"[role='switch']",
	"[role='radio']",
	"[role='tab']",
	"[role='option']",
	"[role='menuitem']",
	"[role='menuitemcheckbox']",
	"[role='menuitemradio']",
	"[role='treeitem']",
].join(", ");

const OPEN_LAYER = [
	"[role='dialog']",
	"[role='alertdialog']",
	"[role='menu']",
	"[role='listbox']",
	"[aria-modal='true']",
	"dialog[open]",
].join(", ");

const layerOpen = () => {
	return !!document.querySelector(OPEN_LAYER);
};

const isPaste = (event: KeyboardEvent) => {
	return (
		event.key.toLowerCase() === "v" &&
		(event.metaKey || event.ctrlKey) &&
		!event.altKey
	);
};

const isTypedCharacter = (event: KeyboardEvent) => {
	if (event.key.length !== 1 || event.metaKey) return false;

	return !event.ctrlKey || event.altKey;
};

export const redirectsToComposer = (event: KeyboardEvent) => {
	if (event.defaultPrevented || event.isComposing) return false;
	if (!isPaste(event) && !isTypedCharacter(event)) return false;

	const target = event.target instanceof Element ? event.target : null;

	if (target?.closest(EDITABLE)) return false;

	return !(event.key === " " && target?.closest(INTERACTIVE));
};

const onScreen = (editor: HTMLElement | undefined) => {
	if (!editor?.isConnected) return false;

	const box = editor.getBoundingClientRect();

	if (box.width === 0 || box.height === 0) return false;

	const x = box.left + box.width / 2;
	const y = box.top + Math.min(box.height / 2, 12);

	if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) {
		return false;
	}

	const hit = document.elementFromPoint(x, y);

	return !!hit?.closest("[data-composer]")?.contains(editor);
};

const createPointerHold = () => {
	let pressed = false;
	let dragging = false;

	const press = () => {
		pressed = true;
	};

	const release = () => {
		pressed = false;
	};

	const track = (event: Event) => {
		if (event instanceof PointerEvent && event.buttons === 0) pressed = false;
	};

	const startDrag = () => {
		dragging = true;
	};

	const endDrag = () => {
		dragging = false;
	};

	const reset = () => {
		pressed = false;
		dragging = false;
	};

	const listeners = [
		["pointerdown", press],
		["pointerup", release],
		["pointercancel", release],
		["pointermove", track],
		["dragstart", startDrag],
		["dragend", endDrag],
		["drop", endDrag],
		["blur", reset],
	] as const;

	for (const [type, listener] of listeners) {
		window.addEventListener(type, listener, true);
	}

	onCleanup(() => {
		for (const [type, listener] of listeners) {
			window.removeEventListener(type, listener, true);
		}
	});

	return () => {
		return pressed || dragging;
	};
};

const releaseStraySelection = (editor: HTMLElement | undefined) => {
	const selection = window.getSelection();

	if (!editor || !selection?.anchorNode) return;
	if (editor.contains(document.activeElement)) return;

	if (editor.contains(selection.anchorNode)) selection.removeAllRanges();
};

export const createTypeToFocus = (options: TypeToFocusOptions) => {
	createEffect(() => {
		if (!options.listening()) return;

		const holding = createPointerHold();

		const leadingSpace = (event: KeyboardEvent) => {
			return event.key === " " && options.empty();
		};

		const onKeyDown = (event: KeyboardEvent) => {
			const editor = options.editor();

			const redirect =
				redirectsToComposer(event) &&
				!leadingSpace(event) &&
				!holding() &&
				!layerOpen() &&
				options.enabled() &&
				options.ownsKeystroke() &&
				onScreen(editor);

			if (redirect) {
				options.focus();
				// Tiptap defers DOM focus; the browser needs it before the key’s default action.
				editor?.focus({ preventScroll: true });

				return;
			}

			releaseStraySelection(editor);
		};

		window.addEventListener("keydown", onKeyDown);
		onCleanup(() => window.removeEventListener("keydown", onKeyDown));
	});
};
