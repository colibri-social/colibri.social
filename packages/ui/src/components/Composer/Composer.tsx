import { AddIcon } from "@solar-icons/solid/bold/add";
import { CheckCircleIcon } from "@solar-icons/solid/bold/check-circle";
import { KeyboardIcon } from "@solar-icons/solid/bold/keyboard";
import { LinkIcon } from "@solar-icons/solid/bold/link";
import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { UnlinkIcon } from "@solar-icons/solid/bold/unlink";
import { createEffect, createSignal, type JSX, on, Show } from "solid-js";
import type { AnimatedIconHandle } from "../../icons/animated/AnimatedIcon";
import { AnimatedGifIcon } from "../../icons/animated/brand";
import { AnimatedSendIcon } from "../../icons/animated/icons";
import { cx } from "../../utils/cx";
import { iconEffectClass } from "../../utils/icon-fx";
import { sameRichText } from "../../utils/rich-text/same-rich-text";
import { createSlot } from "../../utils/slot";
import { utf8Length } from "../../utils/text-length";
import { IconButton } from "../IconButton/IconButton";
import { chatLayoutVars } from "../Message/layout";
import {
	DEFAULT_LINE_HEIGHT,
	RichEditor,
	type RichEditorHandle,
} from "../RichEditor/RichEditor";
import type { RichEditorSources, RichText } from "../RichEditor/types";
import {
	CHARACTER_LIMIT,
	CharacterRing,
	characterRingSlotClass as ringSlotClass,
} from "./CharacterRing";
import { EditBar } from "./ComposerBar";

export type ComposerPlatform = "mobile" | "desktop";

export type ComposerEditing = {
	value: RichText | string;
	onSave: (
		value: RichText,
	) => boolean | undefined | Promise<boolean | undefined>;
	onCancel: () => void;
	allowEmpty?: boolean;
	onEmptySubmit?: () => void;
};

export const COMPOSER_TYPING_INSET = 24;

export type ComposerProps = {
	platform?: ComposerPlatform;
	channelName?: string;
	placeholder?: string;
	value?: RichText | string;
	defaultValue?: RichText | string;
	onInput?: (text: string) => void;
	onChange?: (value: RichText) => void;
	onSend?: (
		value: RichText,
	) => boolean | undefined | Promise<boolean | undefined>;
	maxLength?: number;
	ringThreshold?: number;
	maxLines?: number;
	disabled?: boolean;
	limited?: boolean;
	disabledReason?: JSX.Element;
	disabledAction?: JSX.Element;
	hasAttachments?: boolean;
	canAttach?: boolean;
	onUpload?: (event: MouseEvent) => void;
	onEmoji?: (event: MouseEvent) => void;
	emojiPanelOpen?: boolean;
	onGif?: (event: MouseEvent) => void;
	onEscape?: () => void;
	onEditorKeyDown?: (event: KeyboardEvent) => void;
	onEditLast?: () => boolean;
	onPasteFiles?: (files: File[]) => void;
	sources?: RichEditorSources;
	autofocus?: boolean;
	top?: JSX.Element;
	typing?: JSX.Element;
	editing?: ComposerEditing;
	editorRef?: (handle: RichEditorHandle) => void;
	linkPreviews?: boolean;
	onLinkPreviewsChange?: (show: boolean) => void;
	"aria-label"?: string;
	safeBottom?: boolean;
	class?: string;
};

const DEFAULT_MAX_LINES = 8;

const ROW_PASSTHROUGH =
	"button, a, input, [contenteditable], [data-suggestions]";

const keepEditorFocus = (event: Event) => {
	return event.preventDefault();
};

const toolButtonClass =
	"text-muted-foreground not-aria-disabled:hover:text-foreground data-pressed:text-foreground";

const linkTogglePopClass = cx(
	"[&_svg]:scale-50 [&_svg]:opacity-0 [[data-visible]>&_svg]:scale-100 [[data-visible]>&_svg]:opacity-100",
	"[&_svg]:transition-[scale,opacity] [&_svg]:duration-[calc(var(--duration-pop,320ms)*var(--motion-scale))] [&_svg]:ease-[var(--ease-pop,cubic-bezier(0.34,1.56,0.64,1))]",
	"reduced-motion:[&_svg]:transition-none",
);

const toRichText = (value: RichText | string): RichText => {
	return typeof value === "string" ? { text: value, facets: [] } : value;
};

const textOf = (value: RichText | string | undefined) => {
	return typeof value === "string" ? value : (value?.text ?? "");
};

const LINK_FEATURE = "social.colibri.beta.richtext.facet#link";

const hasLinkFacet = (value: RichText | undefined) => {
	return !!value?.facets.some((facet) =>
		facet.features.some((feature) => feature.$type === LINK_FEATURE),
	);
};

const matches = (value: RichText | string, current: RichText) => {
	return typeof value === "string"
		? value === current.text && current.facets.length === 0
		: sameRichText(value, current);
};

export const Composer = (props: ComposerProps) => {
	const platform = () => {
		return props.platform ?? "mobile";
	};

	const max = () => {
		return props.maxLength ?? CHARACTER_LIMIT;
	};

	const attachable = () => {
		return props.canAttach !== false;
	};

	const pasteFiles = () => {
		return attachable() ? props.onPasteFiles : undefined;
	};

	const top = createSlot(() => props.top);
	const typing = createSlot(() => props.typing);
	const [editor, setEditor] = createSignal<RichEditorHandle>();
	const initialText = textOf(props.value ?? props.defaultValue);

	const current = () => {
		return editor()?.getValue();
	};

	const text = () => {
		return current()?.text ?? initialText;
	};

	const editing = () => {
		return props.editing;
	};

	const sendable = (value: RichText) => {
		if (props.disabled || utf8Length(value.text) > max()) return false;
		if (value.text.trim().length > 0) return true;

		const edit = editing();

		return edit
			? !!edit.allowEmpty || !!edit.onEmptySubmit
			: !!props.hasAttachments;
	};

	const canSend = () => {
		return sendable(current() ?? { text: text(), facets: [] });
	};

	const placeholder = () => {
		return (
			props.placeholder ??
			(props.channelName ? `Message ${props.channelName}` : "Message")
		);
	};

	let sendIcon: AnimatedIconHandle | undefined;

	createEffect(
		on(
			() => props.value,
			(value) => {
				const handle = editor();
				const now = current();

				if (value === undefined || !handle || !now) return;
				if (!matches(value, now)) handle.setValue(value);
			},
			{ defer: true },
		),
	);

	const draftSeed = props.value ?? props.defaultValue ?? "";
	let stashedDraft: RichText | undefined;
	let editingTarget: ComposerEditing | undefined;

	createEffect(
		on([editor, editing], ([handle, edit]) => {
			if (!handle || edit === editingTarget) return;

			const ready = handle.getJSON() !== undefined;

			if (edit && !editingTarget) {
				stashedDraft = ready ? handle.getValue() : toRichText(draftSeed);
			}

			editingTarget = edit;

			if (edit) {
				if (ready) handle.setValue(edit.value);

				queueMicrotask(() => handle.focus("end"));

				return;
			}

			handle.setValue(stashedDraft ?? "");
			stashedDraft = undefined;
		}),
	);

	const saveEdit = (edit: ComposerEditing, value: RichText) => {
		if (matches(edit.value, value)) {
			edit.onCancel();

			return true;
		}

		if (
			value.text.trim().length === 0 &&
			!edit.allowEmpty &&
			edit.onEmptySubmit
		) {
			edit.onEmptySubmit();

			return false;
		}

		return edit.onSave(value);
	};

	const send = (value: RichText) => {
		const edit = editing();

		if (edit) return saveEdit(edit, value);

		const result = props.onSend?.(value);

		if (result !== false) void sendIcon?.play();

		return result;
	};

	const handleEscape = () => {
		const edit = editing();

		if (edit) {
			edit.onCancel();

			return;
		}

		props.onEscape?.();
	};

	const focusFromRow = (event: MouseEvent) => {
		const target = event.target as Element | null;

		if (event.button !== 0 || props.disabled) return;
		if (target?.closest(ROW_PASSTHROUGH)) return;

		event.preventDefault();
		editor()?.focusAt(event.clientX, event.clientY);
	};

	const linkToggleVisible = () => {
		return (
			props.linkPreviews !== undefined && !editing() && hasLinkFacet(current())
		);
	};

	const ringVisible = () => {
		return utf8Length(text()) / max() >= (props.ringThreshold ?? 0.8);
	};

	return (
		<div
			data-composer=""
			data-platform={platform()}
			style={chatLayoutVars(platform())}
			class={cx(
				"relative flex w-full flex-col in-data-side-column:w-[calc(100%+var(--side-column-clearance,0px))]",
				"px-(--composer-padding)",
				platform() === "desktop" ? "pb-4" : "pb-px",
				props.safeBottom &&
					(platform() === "desktop"
						? "px-safe-offset-4 pb-safe-offset-4"
						: "px-safe-offset-2 pb-safe-offset-2 in-data-side-column:pr-[calc(var(--side-column-center,24px)-var(--composer-inset,9px)-16px)]"),
				props.class,
			)}
		>
			<Show when={typing.has()}>
				<div
					data-composer-typing=""
					class={cx(
						"pointer-events-none absolute inset-x-0 bottom-full flex h-6 flex-col justify-end [padding-inline:inherit]",
						platform() === "desktop"
							? "[--typing-ring:var(--card)] [--typing-fade:var(--card-fade)]"
							: "[--typing-ring:var(--background)] [--typing-fade:var(--background-fade)]",
						"bg-[linear-gradient(to_bottom,transparent_0%,var(--typing-fade)_35%,var(--typing-ring)_90%)]",
						"opacity-0 transition-opacity duration-[calc(var(--duration-color)*var(--motion-scale))] ease-[var(--ease-out-quick)] has-data-active:opacity-100",
						"reduced-motion:transition-none",
					)}
				>
					{typing()}
				</div>
			</Show>
			<div data-composer-anchor="" class="relative">
				<div
					data-composer-box=""
					data-limited={props.limited || undefined}
					class={cx(
						"flex flex-col overflow-clip rounded-control-lg border border-popover-highlight bg-popover shadow-[0_0_8px_0_rgb(0_0_0/0.5)] light:shadow-[0_0_8px_0_rgb(0_0_0/0.12)]",
						"has-[[contenteditable=true]:focus]:border-control-border",
						"data-limited:border-destructive data-limited:bg-[color-mix(in_srgb,var(--destructive)_8%,var(--popover))] data-limited:has-[[contenteditable=true]:focus]:border-destructive",
						"transition-[border-color,background-color] duration-[calc(var(--duration-color)*var(--motion-scale))] ease-[var(--ease-out-quick)] reduced-motion:transition-none",
					)}
				>
					<span role="status" class="sr-only">
						{props.limited ? "You're sending messages too fast." : ""}
					</span>
					<EditBar open={!!editing()} onCancel={() => editing()?.onCancel()} />
					<Show when={top.has() && !editing()}>{top()}</Show>
					<Show
						when={!props.disabled}
						fallback={
							<div
								class={cx(
									"flex items-center justify-between gap-3 text-sm text-muted-foreground",
									platform() === "desktop"
										? "min-h-[54px] px-4 py-[11px]"
										: "min-h-12 px-3 py-2",
								)}
							>
								<span>
									{props.disabledReason ??
										"You can't send messages in this channel."}
								</span>
								<Show when={props.disabledAction}>{props.disabledAction}</Show>
							</div>
						}
					>
						<div
							data-composer-row=""
							onMouseDown={focusFromRow}
							class={cx(
								"flex cursor-text items-end [&_[data-suggestions]]:cursor-default",
								platform() === "desktop" ? "gap-3 px-3 py-[11px]" : "gap-2 p-2",
								!attachable() && (platform() === "desktop" ? "pl-4.5" : "pl-4"),
							)}
						>
							<Show when={attachable()}>
								<IconButton
									data-composer-upload=""
									variant="ghost"
									label="Upload a file"
									icon={<AddIcon />}
									class={toolButtonClass}
									disabled={!!editing()}
									onClick={(event) => props.onUpload?.(event)}
								/>
							</Show>
							<div class="flex min-h-8 min-w-0 flex-1 items-center">
								<RichEditor
									platform={platform()}
									placeholder={placeholder()}
									aria-label={props["aria-label"] ?? placeholder()}
									initialValue={
										props.editing?.value ?? props.value ?? props.defaultValue
									}
									maxLines={props.maxLines ?? DEFAULT_MAX_LINES}
									lineHeight={DEFAULT_LINE_HEIGHT}
									canSubmit={sendable}
									onSubmit={send}
									onChange={(value) => props.onChange?.(value)}
									onUserInput={(value) => props.onInput?.(value.text)}
									onEscape={handleEscape}
									onEditorKeyDown={
										editing() ? undefined : props.onEditorKeyDown
									}
									onEditLast={props.onEditLast}
									onPasteFiles={pasteFiles()}
									pasteAsFileOver={pasteFiles() ? max() : undefined}
									sources={props.sources}
									autofocus={props.autofocus}
									anchorSuggestionsToParent
									ref={(handle) => {
										setEditor(handle);
										props.editorRef?.(handle);
									}}
								/>
							</div>
							<span
								data-link-preview-slot=""
								data-visible={linkToggleVisible() || undefined}
								inert={!linkToggleVisible() || undefined}
								class={cx(
									ringSlotClass,
									platform() === "desktop" ? "-ml-3" : "-ml-2",
								)}
							>
								<IconButton
									data-composer-link-previews=""
									data-off={props.linkPreviews === false || undefined}
									variant="ghost"
									label={
										props.linkPreviews === false
											? "Show link previews"
											: "Hide link previews"
									}
									icon={
										props.linkPreviews === false ? <UnlinkIcon /> : <LinkIcon />
									}
									class={cx(
										props.linkPreviews === false
											? toolButtonClass
											: "text-primary-highlight not-aria-disabled:hover:text-primary-highlight",
										linkTogglePopClass,
									)}
									onPointerDown={keepEditorFocus}
									onMouseDown={keepEditorFocus}
									onClick={() =>
										props.onLinkPreviewsChange?.(props.linkPreviews === false)
									}
								/>
							</span>
							<Show when={platform() === "desktop" && attachable()}>
								<IconButton
									variant="ghost"
									label="Send a GIF"
									icon={<AnimatedGifIcon />}
									class={toolButtonClass}
									disabled={!!editing()}
									onClick={(event) => props.onGif?.(event)}
								/>
							</Show>
							<Show when={platform() === "mobile"}>
								<span
									data-ring-slot=""
									data-visible={ringVisible() || undefined}
									class={cx(ringSlotClass, "-ml-2")}
								>
									<CharacterRing
										length={utf8Length(text())}
										max={max()}
										threshold={props.ringThreshold}
									/>
								</span>
							</Show>
							<IconButton
								data-composer-emoji=""
								variant="ghost"
								label={props.emojiPanelOpen ? "Show keyboard" : "Add an emoji"}
								icon={
									props.emojiPanelOpen ? <KeyboardIcon /> : <SmileCircleIcon />
								}
								iconEffect={props.emojiPanelOpen ? undefined : "wiggle"}
								class={toolButtonClass}
								onPointerDown={keepEditorFocus}
								onMouseDown={keepEditorFocus}
								onClick={(event) => props.onEmoji?.(event)}
							/>
							<Show
								when={platform() === "mobile"}
								fallback={
									<span
										data-ring-slot=""
										data-visible={ringVisible() || undefined}
										class={cx(ringSlotClass, "-ml-3")}
									>
										<CharacterRing
											length={utf8Length(text())}
											max={max()}
											threshold={props.ringThreshold}
										/>
									</span>
								}
							>
								<button
									type="button"
									aria-label={editing() ? "Save edit" : "Send message"}
									disabled={!canSend()}
									data-active={canSend() || undefined}
									data-limited={props.limited || undefined}
									data-send-button=""
									data-icon-host=""
									onMouseDown={(event) => event.preventDefault()}
									onClick={() => editor()?.submit()}
									class={cx(
										"pressable focus-ring flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-control-sm border",
										"border-transparent bg-muted text-muted-foreground disabled:cursor-default",
										"data-active:border-primary-highlight data-active:bg-primary data-active:text-primary-foreground",
										"data-active:data-limited:border-destructive-highlight data-active:data-limited:bg-destructive-fill data-active:data-limited:text-destructive-foreground",
										"[&_svg]:pointer-events-none",
									)}
								>
									<Show
										when={editing()}
										fallback={
											<AnimatedSendIcon
												size={20}
												ref={(handle) => {
													sendIcon = handle;
												}}
											/>
										}
									>
										<span class={iconEffectClass("pop")}>
											<CheckCircleIcon class="size-5" />
										</span>
									</Show>
								</button>
							</Show>
						</div>
					</Show>
				</div>
			</div>
		</div>
	);
};
