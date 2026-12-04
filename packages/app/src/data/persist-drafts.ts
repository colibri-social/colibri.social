import type {
	EditorJSON,
	RichEditorHandle,
	RichText,
} from "@colibri-social/ui";
import {
	type Accessor,
	createEffect,
	createSignal,
	on,
	onCleanup,
} from "solid-js";
import {
	readStored,
	readStoredJSON,
	writeStored,
	writeStoredJSON,
} from "./persist";

const DRAFT_PREFIX = "colibri:draft:";
const EDIT_PREFIX = "colibri:edit:";
const THREAD_NAME_PREFIX = "colibri:thread-name:";
const LINK_PREVIEWS_PREFIX = "colibri:link-previews:";
const REPLY_PREFIX = "colibri:reply:";
const SAVE_DELAY_MS = 300;
const READY_FRAMES = 30;

export type ReplyDraft = {
	rkey: string;
	author: string;
};

export const threadStartDraftKey = (channel: string, anchor?: string) => {
	return `${channel}#new-thread${anchor ? `:${anchor}` : ""}`;
};

export const editDraftKey = (channel: string, rkey: string) => {
	return `${channel}/${rkey}`;
};

const isEditorJSON = (value: unknown): value is EditorJSON => {
	return (
		!!value &&
		typeof value === "object" &&
		(value as { type?: unknown }).type === "doc"
	);
};

const isRichText = (value: unknown): value is RichText => {
	return (
		!!value &&
		typeof value === "object" &&
		typeof (value as { text?: unknown }).text === "string" &&
		Array.isArray((value as { facets?: unknown }).facets)
	);
};

const isReplyDraft = (value: unknown): value is ReplyDraft => {
	return (
		!!value &&
		typeof value === "object" &&
		typeof (value as { rkey?: unknown }).rkey === "string" &&
		typeof (value as { author?: unknown }).author === "string"
	);
};

export const readComposerDraft = (key: string) => {
	return readStoredJSON(DRAFT_PREFIX + key, isEditorJSON);
};

export const writeComposerDraft = (
	key: string,
	json: EditorJSON | undefined,
) => {
	return writeStoredJSON(DRAFT_PREFIX + key, json);
};

export const readEditDraft = (key: string) => {
	return readStoredJSON(EDIT_PREFIX + key, isRichText);
};

export const writeEditDraft = (key: string, value: RichText | undefined) => {
	return writeStoredJSON(EDIT_PREFIX + key, value);
};

export const readThreadNameDraft = (key: string) => {
	return readStored(THREAD_NAME_PREFIX + key) ?? "";
};

export const writeThreadNameDraft = (key: string, name: string) => {
	return writeStored(THREAD_NAME_PREFIX + key, name.trim() ? name : undefined);
};

export const readLinkPreviewsDraft = (key: string): boolean | undefined => {
	const stored = readStored(LINK_PREVIEWS_PREFIX + key);

	if (stored === "on") return true;
	if (stored === "off") return false;

	return undefined;
};

export const writeLinkPreviewsDraft = (
	key: string,
	show: boolean | undefined,
) => {
	return writeStored(
		LINK_PREVIEWS_PREFIX + key,
		show === undefined ? undefined : show ? "on" : "off",
	);
};

export const readReplyDraft = (key: string) => {
	return readStoredJSON(REPLY_PREFIX + key, isReplyDraft);
};

export const writeReplyDraft = (key: string, value: ReplyDraft | undefined) => {
	return writeStoredJSON(REPLY_PREFIX + key, value);
};

const attachmentDrafts = new Map<string, File[]>();

export const readAttachmentDraft = (key: string): readonly File[] => {
	return attachmentDrafts.get(key) ?? [];
};

export const clearAttachmentDrafts = () => {
	return attachmentDrafts.clear();
};

export const writeAttachmentDraft = (key: string, files: readonly File[]) => {
	if (files.length === 0) attachmentDrafts.delete(key);
	else attachmentDrafts.set(key, [...files]);
};

const whenReady = (
	handle: RichEditorHandle,
	run: () => void,
	frames = READY_FRAMES,
) => {
	if (handle.getJSON() !== undefined) {
		run();

		return;
	}

	if (frames <= 0) return;

	requestAnimationFrame(() => whenReady(handle, run, frames - 1));
};

export type ComposerDraftOptions = {
	key: Accessor<string | undefined>;
	paused?: Accessor<boolean>;
	attachments?: {
		files: Accessor<readonly File[]>;
		add: (files: File[]) => void;
	};
};

export const createComposerDraft = (options: ComposerDraftOptions) => {
	let handle: RichEditorHandle | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pendingKey: string | undefined;
	let snapshot: { json: EditorJSON; empty: boolean } | undefined;
	let alive = true;

	const [linkPreviews, setLinkPreviewsSignal] = createSignal<
		boolean | undefined
	>();

	const forgetLinkPreviews = (key: string) => {
		writeLinkPreviewsDraft(key, undefined);

		if (options.key() === key) setLinkPreviewsSignal(undefined);
	};

	const capture = () => {
		const current = handle;
		const json = current?.getJSON();

		if (!current || json === undefined) return snapshot;

		return { json, empty: current.isEmpty() };
	};

	const save = (key: string) => {
		const state = capture();

		snapshot = undefined;

		if (!state) return;

		writeComposerDraft(key, state.empty ? undefined : state.json);

		if (state.empty) forgetLinkPreviews(key);
	};

	const flush = () => {
		if (timer !== undefined) clearTimeout(timer);

		timer = undefined;

		const key = pendingKey;

		pendingKey = undefined;

		if (key) save(key);
	};

	const restore = (key: string) => {
		const current = handle;

		if (!current) return;

		whenReady(current, () => {
			if (handle !== current || options.key() !== key) return;
			if (options.paused?.()) return;

			const stored = readComposerDraft(key);

			if (stored && current.isEmpty()) current.setJSON(stored);
		});
	};

	const changed = () => {
		const key = options.key();

		if (!key || options.paused?.()) return;
		if (pendingKey && pendingKey !== key) flush();

		pendingKey = key;
		snapshot = capture();

		if (timer !== undefined) clearTimeout(timer);

		timer = setTimeout(flush, SAVE_DELAY_MS);
	};

	const clear = () => {
		if (timer !== undefined) clearTimeout(timer);

		timer = undefined;
		pendingKey = undefined;
		snapshot = undefined;

		const key = options.key();

		if (key) {
			writeComposerDraft(key, undefined);
			writeAttachmentDraft(key, []);
			writeReplyDraft(key, undefined);
			forgetLinkPreviews(key);
		}
	};

	createEffect(
		on(options.key, (key, previous) => {
			if (previous && previous !== key) flush();

			setLinkPreviewsSignal(key ? readLinkPreviewsDraft(key) : undefined);

			if (!key) return;

			restore(key);

			const attachments = options.attachments;

			if (!attachments) return;

			const files = readAttachmentDraft(key);

			if (files.length > 0 && attachments.files().length === 0) {
				attachments.add([...files]);
			}
		}),
	);

	const attachments = options.attachments;

	if (attachments) {
		createEffect(
			on(
				attachments.files,
				(files) => {
					const key = options.key();

					if (!key) return;

					if (files.length > 0) {
						writeAttachmentDraft(key, files);

						return;
					}

					queueMicrotask(() => {
						if (alive) writeAttachmentDraft(key, []);
					});
				},
				{ defer: true },
			),
		);
	}

	onCleanup(() => {
		alive = false;
		flush();
	});

	return {
		bind: (next: RichEditorHandle) => {
			if (handle !== next) flush();

			handle = next;

			const key = options.key();

			if (key) restore(key);
		},
		changed,
		flush,
		clear,
		linkPreviews,
		setLinkPreviews: (show: boolean) => {
			setLinkPreviewsSignal(show);

			const key = options.key();

			if (key) writeLinkPreviewsDraft(key, show);
		},
	};
};
