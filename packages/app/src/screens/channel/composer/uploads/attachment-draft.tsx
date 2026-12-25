import { classifyThrown, createLogger } from "@colibri-social/lib";
import { OUTBOX_MAX_QUEUED_BYTES } from "@colibri-social/sdk/outbox";
import {
	AttachmentTray,
	formatSizeLimit,
	type PendingAttachment,
	toast,
} from "@colibri-social/ui";
import {
	type Component,
	createRenderEffect,
	createSignal,
	onCleanup,
	Show,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { throttleToFrames } from "../../../../auth/upload-progress";
import {
	cancelOptimizing,
	startOptimizing,
} from "../../../../data/optimize/jobs";
import { isOptimizable } from "../../../../data/optimize/rules";
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS } from "../../../../data/source";
import {
	asPlainFile,
	IMAGE_PREVIEW,
	needsReencode,
	reencodeAsServable,
	videoThumbnail,
} from "./attachment-prepare";

export type DraftItem = {
	id: string;
	file: File;
	previewSrc?: string;
	spoiler?: boolean;
	alt?: string;
	ready?: File;
	progress?: number;
	failed?: boolean;
};

export type DraftFile = Pick<
	DraftItem,
	"file" | "previewSrc" | "spoiler" | "alt"
>;

export type AttachmentDraftOptions = {
	max?: number;
	maxBytes?: () => number;
	notify?: (message: string) => void;
	thumbnail?: (file: File) => Promise<string | undefined>;
	reencode?: (file: File) => Promise<File>;
};

const log = createLogger("attachment-draft");

export const tooManyMessage = (max: number) => {
	return `You can attach up to ${max} files per message.`;
};

export const tooLargeMessage = (name: string, maxBytes: number) => {
	return `"${name}" is too large. Files can be up to ${formatSizeLimit(maxBytes)}.`;
};

export const attachedAsFileMessage = (name: string) => {
	return `"${name}" couldn't be turned into a picture, so it will be sent as a file.`;
};

const spoileredFiles = new WeakSet<File>();
const describedFiles = new WeakMap<File, string>();
const preparedFiles = new WeakMap<File, File>();

let counter = 0;

const nextId = () => {
	return `draft-${Date.now().toString(36)}-${counter++}`;
};

const revoke = (src: string | undefined) => {
	if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
};

export const createAttachmentDraft = (options: AttachmentDraftOptions = {}) => {
	const max = options.max ?? MAX_ATTACHMENTS;
	const maxBytes = options.maxBytes ?? (() => MAX_ATTACHMENT_BYTES);
	const notify = options.notify ?? ((message: string) => toast.error(message));
	const thumbnail = options.thumbnail ?? videoThumbnail;
	const reencode = options.reencode ?? reencodeAsServable;
	const [items, setItems] = createSignal<readonly DraftItem[]>([]);
	let disposed = false;

	const prepare = async (file: File): Promise<File> => {
		const known = preparedFiles.get(file);

		if (known) return known;

		let prepared: File;

		try {
			prepared = await reencode(file);
		} catch (error) {
			log.warn("image re-encode failed", {
				code: classifyThrown(error).code,
				type: file.type,
			});

			notify(attachedAsFileMessage(file.name));
			prepared = asPlainFile(file);
		}

		preparedFiles.set(file, prepared);

		return prepared;
	};

	const update = (id: string, next: Partial<DraftItem>) => {
		setItems((list) =>
			list.map((entry) => (entry.id === id ? { ...entry, ...next } : entry)),
		);
	};

	const track = (item: DraftItem) => {
		const job = startOptimizing(item.file);

		const progress = throttleToFrames((fraction) =>
			update(item.id, { progress: fraction }),
		);

		const stop = job.listen(progress.report);

		const settle = () => {
			stop();
			progress.stop();
		};

		job.result.then(
			(ready) => {
				settle();

				if (disposed || !items().some((entry) => entry.id === item.id)) {
					return;
				}

				const limit = maxBytes();

				if (ready.size > limit) {
					notify(tooLargeMessage(item.file.name, limit));
					update(item.id, { progress: undefined, failed: true });

					return;
				}

				update(item.id, { ready, progress: undefined });
			},
			() => {
				settle();

				if (!disposed) update(item.id, { progress: undefined });
			},
		);
	};

	const attachThumbnail = async (item: DraftItem) => {
		const optimizing = startOptimizing(item.file).result;

		const attached = () => {
			return items().some((entry) => entry.id === item.id);
		};

		let src = await thumbnail(item.file);

		if (!src && attached()) {
			const ready = await optimizing.catch(() => undefined);

			if (ready && ready !== item.file && attached()) {
				src = await thumbnail(ready);
			}
		}

		if (!attached()) {
			revoke(src);

			return;
		}

		if (!src) {
			log.warn("video thumbnail unavailable", { type: item.file.type });

			return;
		}

		update(item.id, { previewSrc: src });
	};

	const accept = (incoming: File[]) => {
		const room = max - items().length;

		if (incoming.length > room) notify(tooManyMessage(max));

		const accepted: DraftItem[] = [];

		for (const file of incoming.slice(0, Math.max(0, room))) {
			const limit = isOptimizable(file.type)
				? OUTBOX_MAX_QUEUED_BYTES
				: maxBytes();

			if (file.size > limit) {
				notify(tooLargeMessage(file.name, limit));

				continue;
			}

			accepted.push({
				id: nextId(),
				file,
				previewSrc: IMAGE_PREVIEW.test(file.type)
					? URL.createObjectURL(file)
					: undefined,
				...(spoileredFiles.has(file) ? { spoiler: true } : {}),
				...(describedFiles.has(file) ? { alt: describedFiles.get(file) } : {}),
				...(isOptimizable(file.type) ? { progress: 0 } : {}),
			});
		}

		if (accepted.length === 0) return;

		setItems((list) => [...list, ...accepted]);

		for (const item of accepted) {
			if (isOptimizable(item.file.type)) track(item);
		}

		for (const item of accepted) {
			if (item.file.type.startsWith("video/")) void attachThumbnail(item);
		}
	};

	const addFiles = (files: Iterable<File>) => {
		const incoming = [...files];

		if (incoming.length === 0) return;

		if (incoming.some(needsReencode)) {
			void Promise.all(
				incoming.map((file) => (needsReencode(file) ? prepare(file) : file)),
			).then((prepared) => {
				if (!disposed) accept(prepared);
			});

			return;
		}

		accept(incoming);
	};

	const remove = (id: string) => {
		const item = items().find((entry) => entry.id === id);

		if (!item) return;

		revoke(item.previewSrc);
		cancelOptimizing(item.file);
		spoileredFiles.delete(item.file);
		describedFiles.delete(item.file);
		setItems((list) => list.filter((entry) => entry.id !== id));
	};

	const toggleSpoiler = (id: string) => {
		const item = items().find((entry) => entry.id === id);

		if (!item) return;

		const spoiler = !item.spoiler;

		if (spoiler) spoileredFiles.add(item.file);
		else spoileredFiles.delete(item.file);

		setItems((list) =>
			list.map((entry) => (entry.id === id ? { ...entry, spoiler } : entry)),
		);
	};

	const setAlt = (id: string, text: string) => {
		const item = items().find((entry) => entry.id === id);

		if (!item) return;

		const alt = text.trim() || undefined;

		if (alt) describedFiles.set(item.file, alt);
		else describedFiles.delete(item.file);

		setItems((list) =>
			list.map((entry) => (entry.id === id ? { ...entry, alt } : entry)),
		);
	};

	const clear = () => {
		for (const item of items()) {
			revoke(item.previewSrc);
			cancelOptimizing(item.file);
		}

		setItems([]);
	};

	const take = (): DraftFile[] => {
		const taken = items().map(({ file, ready, previewSrc, spoiler, alt }) => ({
			file: ready ?? file,
			previewSrc,
			...(spoiler ? { spoiler: true } : {}),
			...(alt ? { alt } : {}),
		}));

		for (const { file } of items()) {
			spoileredFiles.delete(file);
			describedFiles.delete(file);
		}

		setItems([]);

		return taken;
	};

	const pick = () => {
		const input = document.createElement("input");

		input.type = "file";
		input.multiple = true;
		input.style.display = "none";

		input.addEventListener(
			"change",
			() => {
				if (input.files) addFiles(input.files);

				input.remove();
			},
			{ once: true },
		);

		input.addEventListener("cancel", () => input.remove(), { once: true });

		document.body.append(input);
		input.click();
	};

	onCleanup(() => {
		disposed = true;
		clear();
	});

	const [trayItems, setTrayItems] = createStore<PendingAttachment[]>([]);

	createRenderEffect(() =>
		setTrayItems(
			reconcile(
				items().map((item) => ({
					id: item.id,
					name: item.ready?.name ?? item.file.name,
					size: (item.ready ?? item.file).size,
					progress: item.progress,
					failed: item.failed,
					previewSrc: item.previewSrc,
					spoiler: item.spoiler,
					alt: item.alt,
				})),
				{ key: "id" },
			),
		),
	);

	const Tray: Component = () => {
		return (
			<Show when={items().length > 0}>
				<div data-attachment-draft="" class="flex flex-col">
					<AttachmentTray
						items={trayItems}
						max={max}
						onRemove={remove}
						onToggleSpoiler={toggleSpoiler}
						onAltChange={setAlt}
					/>
				</div>
			</Show>
		);
	};

	return {
		items,
		pick,
		addFiles,
		remove,
		toggleSpoiler,
		setAlt,
		clear,
		take,
		Tray,
		hasAttachments: () => items().length > 0,
	};
};

export type AttachmentDraft = ReturnType<typeof createAttachmentDraft>;
