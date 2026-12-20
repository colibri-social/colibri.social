import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { createEffect, createSignal, on, onMount, Show } from "solid-js";
import { cx } from "../../utils/cx";
import { sameRichText } from "../../utils/rich-text/same-rich-text";
import { utf8Length } from "../../utils/text-length";
import { Button } from "../Button/Button";
import {
	CHARACTER_LIMIT,
	CharacterRing,
	characterRingSlotClass,
} from "../Composer/CharacterRing";
import type { EmojiPick, EmojiPickerProps } from "../EmojiPicker/EmojiPicker";
import { EmojiPickerPopover } from "../EmojiPicker/EmojiPickerPopover";
import { IconButton } from "../IconButton/IconButton";
import { RichEditor, type RichEditorHandle } from "../RichEditor/RichEditor";
import type { RichEditorSources, RichText } from "../RichEditor/types";
import type { MessagePlatform } from "./message-row-types";

export type MessageEditing = {
	value: RichText | string;
	baseline?: RichText | string;
	onSave: (value: RichText) => unknown;
	onCancel: () => void;
	onChange?: (value: RichText) => void;
	allowEmpty?: boolean;
	onEmptySubmit?: () => void;
	focusRequest?: number;
	maxLength?: number;
	sources?: RichEditorSources;
	placeholder?: string;
	emoji?: Omit<EmojiPickerProps, "platform" | "onPick" | "autofocus">;
};

export const emojiPickText = (pick: EmojiPick) => {
	return pick.kind === "unicode" ? pick.emoji : `:${pick.emoji.name}:`;
};

export type MessageEditorProps = {
	editing: MessageEditing;
	platform?: MessagePlatform;
	class?: string;
};

const toRichText = (value: RichText | string): RichText => {
	return typeof value === "string" ? { text: value, facets: [] } : value;
};

const RING_THRESHOLD = 0.8;
const FOCUS_ATTEMPTS = 4;

const hintButton =
	"cursor-pointer rounded-control-xs font-semibold text-primary-highlight outline-none hover:underline focus-ring disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline";

export const MessageEditor = (props: MessageEditorProps) => {
	const original = toRichText(props.editing.value);
	const baseline = toRichText(props.editing.baseline ?? props.editing.value);
	const [current, setCurrent] = createSignal<RichText>(original);
	const [saving, setSaving] = createSignal(false);
	const [handle, setHandle] = createSignal<RichEditorHandle>();
	const [emojiOpen, setEmojiOpen] = createSignal(false);
	let root: HTMLDivElement | undefined;

	const platform = () => {
		return props.platform ?? "desktop";
	};

	const ringVisible = () => {
		return utf8Length(current().text) / max() >= RING_THRESHOLD;
	};

	const max = () => {
		return props.editing.maxLength ?? CHARACTER_LIMIT;
	};

	const isEmpty = (value: RichText) => {
		return value.text.trim().length === 0;
	};

	const deletesWhenEmpty = () => {
		return !props.editing.allowEmpty && !!props.editing.onEmptySubmit;
	};

	const saveable = (value: RichText) => {
		if (utf8Length(value.text) > max()) return false;
		if (isEmpty(value)) return !!props.editing.allowEmpty || deletesWhenEmpty();

		return true;
	};

	const save = async (value: RichText): Promise<boolean> => {
		if (saving() || !saveable(value)) return false;

		if (sameRichText(value, baseline)) {
			props.editing.onCancel();

			return true;
		}

		if (isEmpty(value) && deletesWhenEmpty()) {
			props.editing.onEmptySubmit?.();

			return false;
		}

		setSaving(true);

		try {
			const result = await props.editing.onSave(value);

			return result !== false;
		} catch {
			return false;
		} finally {
			setSaving(false);
		}
	};

	const cancel = () => {
		if (saving()) return;

		props.editing.onCancel();
	};

	const focusEditor = (attempts = FOCUS_ATTEMPTS) => {
		if (!root?.isConnected) return;

		const element = handle()?.element();

		if (element?.isConnected && !element.contains(document.activeElement)) {
			handle()?.focus("end");
		}

		if (element?.contains(document.activeElement) || attempts <= 1) return;

		requestAnimationFrame(() => focusEditor(attempts - 1));
	};

	onMount(() => {
		queueMicrotask(() => {
			focusEditor();
			root?.scrollIntoView?.({ block: "nearest" });
		});
	});

	createEffect(
		on(
			() => props.editing.focusRequest,
			() => focusEditor(),
			{ defer: true },
		),
	);

	return (
		<div
			ref={root}
			data-message-editor=""
			data-platform={platform()}
			class={cx("flex min-w-0 flex-col gap-1.5", props.class)}
		>
			<div
				data-message-editor-box=""
				class={cx(
					"flex min-w-0 items-start gap-2 rounded-control border border-control-border bg-secondary px-3 py-2",
					"focus-within:border-primary focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_25%,transparent)]",
				)}
			>
				<RichEditor
					platform={platform()}
					aria-label="Edit message"
					placeholder={
						props.editing.placeholder ??
						(props.editing.allowEmpty ? "Add a message" : undefined)
					}
					initialValue={original}
					submitOnEnter={platform() === "desktop"}
					maxLength={max()}
					maxLines={10}
					disabled={saving()}
					sources={props.editing.sources}
					canSubmit={saveable}
					onSubmit={save}
					onEscape={cancel}
					onChange={(value) => {
						setCurrent(value);
						props.editing.onChange?.(value);
					}}
					ref={setHandle}
				/>
				<EmojiPickerPopover
					{...(props.editing.emoji ?? {})}
					open={emojiOpen()}
					onOpenChange={setEmojiOpen}
					returnFocusTo={() => handle()?.element()}
					platform={platform()}
					placement="top-end"
					onPick={(pick) => handle()?.insertText(emojiPickText(pick))}
					anchor={
						<IconButton
							variant="ghost"
							label="Add an emoji"
							icon={<SmileCircleIcon />}
							data-message-editor-emoji=""
							class="-my-1 -mr-1.5 shrink-0 text-muted-foreground hover:text-foreground"
							disabled={saving()}
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => setEmojiOpen((open) => !open)}
						/>
					}
				/>
				<span
					data-ring-slot=""
					data-visible={ringVisible() || undefined}
					class={cx(characterRingSlotClass, "-my-1 -ml-2")}
				>
					<CharacterRing
						length={utf8Length(current().text)}
						max={max()}
						threshold={RING_THRESHOLD}
					/>
				</span>
			</div>
			<Show
				when={platform() === "mobile"}
				fallback={
					<p
						data-message-editor-hint=""
						class="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground"
					>
						<small class="text-xs">
							escape to{" "}
							<button
								type="button"
								class={hintButton}
								disabled={saving()}
								onClick={cancel}
							>
								cancel
							</button>
						</small>
						<span
							aria-hidden="true"
							class="size-1 shrink-0 rounded-full bg-muted-foreground"
						/>
						<small class="text-xs">
							enter to{" "}
							<button
								type="button"
								class={hintButton}
								disabled={saving() || !saveable(current())}
								onClick={() => handle()?.submit()}
							>
								submit
							</button>
						</small>
					</p>
				}
			>
				<div data-message-editor-actions="" class="flex justify-end gap-2">
					<Button
						variant="secondary"
						class="h-8 rounded-control-sm px-3"
						disabled={saving()}
						onClick={cancel}
					>
						Cancel
					</Button>
					<Button
						class="h-8 rounded-control-sm px-3"
						loading={saving()}
						disabled={!saveable(current())}
						onMouseDown={(event) => event.preventDefault()}
						onClick={() => handle()?.submit()}
					>
						Save
					</Button>
				</div>
			</Show>
		</div>
	);
};
