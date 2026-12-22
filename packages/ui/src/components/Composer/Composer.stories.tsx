import { ArchiveDownMinimalisticIcon } from "@solar-icons/solid/bold/archive-down-minimalistic";
import { TrashBinTrashIcon } from "@solar-icons/solid/bold/trash-bin-trash";
import { createSignal, For, type JSX } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { focusRingClip } from "../../foundations/focus-ring-test";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { MESSAGE_LINE_HEIGHT } from "../../utils/typography";
import { storyImages } from "../Banner/story-images";
import { Button } from "../Button/Button";
import {
	type MediaPickerKind,
	MediaPickers,
} from "../MediaPickerSheet/MediaPickerSheet";
import type { RichEditorHandle } from "../RichEditor/RichEditor";
import type { MemberSuggestion, RichEditorSources } from "../RichEditor/types";
import { AttachmentTray, type PendingAttachment } from "./AttachmentTray";
import { CHARACTER_LIMIT, CharacterRing } from "./CharacterRing";
import { Composer } from "./Composer";
import { ComposerBar, ReplyBar } from "./ComposerBar";
import { SlowDownDialog } from "./SlowDownDialog";
import { TypingIndicator, type TypingUser } from "./TypingIndicator";

const meta = {
	title: "Messaging/Composer",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const onSend = fn();
const onCancel = fn();

const MobileScreen = (props: { children: JSX.Element }) => {
	return (
		<div class="flex min-h-screen flex-col justify-end bg-background pt-16 pb-6">
			{props.children}
		</div>
	);
};

const DesktopScreen = (props: { children: JSX.Element }) => {
	return (
		<div class="flex min-h-[420px] w-full flex-col justify-end bg-card pt-16">
			{props.children}
		</div>
	);
};

const typists: TypingUser[] = [
	{ name: "Username", color: "#4ade80" },
	{ name: "Lou", avatarSrc: storyImages.violetIcon() },
	{ name: "Kris", avatarSrc: storyImages.amberIcon() },
	{ name: "Tim", avatarSrc: storyImages.tealIcon() },
];

const textarea = (canvasElement: HTMLElement) => {
	return within(canvasElement).getByRole("textbox") as HTMLElement;
};

const scroller = (canvasElement: HTMLElement) => {
	return textarea(canvasElement).parentElement as HTMLElement;
};

const isEmpty = (canvasElement: HTMLElement) => {
	return canvasElement
		.querySelector("[data-rich-editor]")
		?.hasAttribute("data-empty");
};

const lineBreaks = (canvasElement: HTMLElement) => {
	return textarea(canvasElement).querySelectorAll("p").length - 1;
};

export const MobileEmpty: Story = {
	render: () => (
		<MobileScreen>
			<Composer channelName="general" onSend={onSend} />
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		onSend.mockClear();

		const canvas = within(canvasElement);
		const send = canvas.getByRole("button", { name: "Send message" });

		await expect(send).toBeDisabled();
		await userEvent.type(textarea(canvasElement), "   ");
		await expect(send).toBeDisabled();
		await userEvent.type(textarea(canvasElement), "Hi there");
		await expect(send).toBeEnabled();

		const icon = send.querySelector("svg");

		await userEvent.click(send);

		await expect(onSend).toHaveBeenCalledWith({
			text: "Hi there",
			facets: [],
			suppressedEmbeds: [],
		});

		await expect(icon).toHaveAttribute("data-attention");
		await waitFor(() => expect(isEmpty(canvasElement)).toBe(true));
		await expect(send).toBeDisabled();

		await waitFor(() => expect(icon).not.toHaveAttribute("data-attention"), {
			timeout: 4000,
		});
	},
};

export const FocusedBorder: Story = {
	render: () => (
		<MobileScreen>
			<Composer channelName="general" onSend={onSend} />
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		const box = canvasElement.querySelector(
			"[data-composer-box]",
		) as HTMLElement;

		const field = textarea(canvasElement);

		const border = () => {
			return getComputedStyle(box).borderTopColor;
		};

		const resting = border();

		await userEvent.click(field);
		await waitFor(() => expect(border()).not.toBe(resting));
		field.blur();
		await waitFor(() => expect(border()).toBe(resting));

		const button = within(box).getByRole("button", { name: "Add an emoji" });

		button.focus();
		await expect(document.activeElement).toBe(button);
		await expect(border()).toBe(resting);
	},
};

export const EmojiPanelSwapsKeyboard: Story = {
	render: () => {
		const [open, setOpen] = createSignal<MediaPickerKind | null>(null);
		let editor: RichEditorHandle | undefined;

		return (
			<MobileScreen>
				<Composer
					channelName="general"
					onSend={onSend}
					emojiPanelOpen={open() !== null}
					editorRef={(handle) => {
						editor = handle;
					}}
					onEmoji={() => {
						if (open()) {
							editor?.focus(null);
							setOpen(null);

							return;
						}

						setOpen("emoji");
						editor?.blur();
					}}
				/>
				<MediaPickers
					platform="mobile"
					open={open()}
					onOpenChange={setOpen}
					emoji={{}}
					gif={{
						source: {
							search: async () => ({ gifs: [] }),
							trending: async () => ({ gifs: [] }),
							categories: async () => [],
						},
					}}
					onEmoji={() => {}}
					onGif={() => {}}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		const field = textarea(canvasElement);

		await userEvent.click(field);
		await waitFor(() => expect(field).toHaveFocus());

		const canvas = within(canvasElement);
		const losses: string[] = [];

		const onFocusIn = (event: FocusEvent) => {
			const target = event.target as HTMLElement;

			if (target !== field) losses.push(target.tagName);
		};

		document.addEventListener("focusin", onFocusIn);
		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));

		const panel = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(
				"[data-media-picker-panel]",
			);

			expect(element).not.toBeNull();

			return element as HTMLElement;
		});

		document.removeEventListener("focusin", onFocusIn);
		await expect(losses).toEqual([]);
		await expect(field).not.toHaveFocus();

		await expect(
			within(panel).getByRole("searchbox", { name: "Search emoji" }),
		).not.toHaveFocus();

		await userEvent.click(
			canvas.getByRole("button", { name: "Show keyboard" }),
		);

		await waitFor(() => expect(field).toHaveFocus());

		await waitFor(() =>
			expect(document.querySelector("[data-media-picker-panel]")).toBeNull(),
		);

		await expect(
			canvas.getByRole("button", { name: "Add an emoji" }),
		).toBeInTheDocument();
	},
};

export const MobileTyping: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				defaultValue="Did you feed them once?"
				onSend={onSend}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		onSend.mockClear();

		const field = textarea(canvasElement);

		await userEvent.click(field);
		await userEvent.keyboard("{Enter}");
		await expect(onSend).not.toHaveBeenCalled();
		await waitFor(() => expect(lineBreaks(canvasElement)).toBe(1));
	},
};

const eightPlusLines = [
	"Text content that goes on for up to eight lines:",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"10",
].join("\n");

export const MobileOverflow: Story = {
	render: () => (
		<MobileScreen>
			<Composer channelName="general" onSend={onSend} />
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		const field = textarea(canvasElement);
		const box = scroller(canvasElement);

		await expect(box.getBoundingClientRect().height).toBe(MESSAGE_LINE_HEIGHT);
		await userEvent.click(field);
		await userEvent.keyboard("1{Enter}2{Enter}3");

		await waitFor(() =>
			expect(box.getBoundingClientRect().height).toBe(MESSAGE_LINE_HEIGHT * 3),
		);

		await userEvent.keyboard("{Enter}");
		await userEvent.paste(eightPlusLines);

		await waitFor(() =>
			expect(box.getBoundingClientRect().height).toBe(MESSAGE_LINE_HEIGHT * 8),
		);

		await expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
		await userEvent.paste("\n11\n12");

		await expect(box.getBoundingClientRect().height).toBe(
			MESSAGE_LINE_HEIGHT * 8,
		);
	},
};

const onPasteFiles = fn();

export const DesktopWithoutAttachments: Story = {
	render: () => (
		<DesktopScreen>
			<Composer
				platform="desktop"
				channelName="general"
				canAttach={false}
				onPasteFiles={onPasteFiles}
			/>
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		onPasteFiles.mockClear();

		const canvas = within(canvasElement);

		await expect(
			canvas.queryByRole("button", { name: "Upload a file" }),
		).toBeNull();

		await expect(
			canvas.queryByRole("button", { name: "Send a GIF" }),
		).toBeNull();

		const field = textarea(canvasElement);
		const data = new DataTransfer();

		data.items.add(new File(["x"], "cat.png", { type: "image/png" }));

		field.dispatchEvent(
			new ClipboardEvent("paste", {
				clipboardData: data,
				bubbles: true,
				cancelable: true,
			}),
		);

		await expect(onPasteFiles).not.toHaveBeenCalled();
		await expectNoLayoutIssues(canvasElement);
	},
};

const pressRow = async (row: HTMLElement, clientX: number, clientY: number) => {
	await userEvent.pointer({
		keys: "[MouseLeft]",
		target: row,
		coords: { clientX, clientY },
	});
};

export const DesktopRowPaddingFocuses: Story = {
	render: () => (
		<DesktopScreen>
			<Composer
				platform="desktop"
				channelName="general"
				defaultValue="hello world"
			/>
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		const field = textarea(canvasElement);

		const row = canvasElement.querySelector(
			"[data-composer-row]",
		) as HTMLElement;

		const text = field.querySelector("p")?.firstChild as Text;
		const range = document.createRange();

		range.setStart(text, 5);
		range.setEnd(text, 6);

		const glyph = range.getBoundingClientRect();
		const rowTop = row.getBoundingClientRect().top;

		await expect(getComputedStyle(row).cursor).toBe("text");
		await expect(rowTop + 4).toBeLessThan(field.getBoundingClientRect().top);

		await pressRow(row, glyph.left + glyph.width / 2, rowTop + 4);

		await waitFor(() => expect(field).toHaveFocus());

		const caret = window.getSelection()?.anchorOffset ?? 0;

		await expect(caret).toBeGreaterThanOrEqual(5);
		await expect(caret).toBeLessThanOrEqual(6);

		field.blur();

		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Add an emoji" }),
		);

		await expect(field).not.toHaveFocus();
	},
};

export const DesktopSend: Story = {
	render: () => (
		<DesktopScreen>
			<Composer platform="desktop" channelName="general" onSend={onSend} />
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		onSend.mockClear();

		const canvas = within(canvasElement);

		const box = canvasElement.querySelector(
			"[data-composer-box]",
		) as HTMLElement;

		await expect(box.getBoundingClientRect().height).toBeCloseTo(56, 0);

		await expect(
			canvas.queryByRole("button", { name: "Send message" }),
		).toBeNull();

		const field = textarea(canvasElement);

		await userEvent.click(field);
		await userEvent.keyboard("First line{Shift>}{Enter}{/Shift}second line");
		await expect(lineBreaks(canvasElement)).toBe(1);
		await expect(onSend).not.toHaveBeenCalled();
		await userEvent.keyboard("{Enter}");

		await expect(onSend).toHaveBeenCalledWith({
			text: "First line\nsecond line",
			facets: [],
			suppressedEmbeds: [],
		});

		await waitFor(() => expect(isEmpty(canvasElement)).toBe(true));

		await waitFor(() =>
			expect(box.getBoundingClientRect().height).toBeCloseTo(56, 0),
		);

		await userEvent.keyboard("{Enter}");
		await expect(onSend).toHaveBeenCalledTimes(1);
	},
};

const suggestionMembers = (): MemberSuggestion[] => {
	return [
		{
			did: "did:plc:lou",
			name: "Lou",
			handle: "lou.gg",
			owner: true,
			role: {
				name: "Admins",
				color: "#f97316",
				badge: { kind: "icon", name: "shield-star" },
			},
		},
		{
			did: "did:plc:lena",
			name: "Lena",
			handle: "lena.bsky.social",
			role: { name: "Moderators", color: "#5cadff" },
		},
		{
			did: "did:plc:lark",
			name: "Lark the very talkative courier bot with a long name",
			handle: "lark.bots.colibri.social",
			bot: true,
		},
	];
};

const suggestionSources: RichEditorSources = {
	searchMembers: (query, limit) =>
		suggestionMembers()
			.filter((member) =>
				member.name.toLowerCase().startsWith(query.toLowerCase()),
			)
			.slice(0, limit),
};

const expectSuggestionsAnchored = async (canvasElement: HTMLElement) => {
	const field = textarea(canvasElement);

	await userEvent.click(field);
	await userEvent.keyboard("Hey @l");

	const list = await within(canvasElement).findByRole("listbox", {
		name: "Suggestions",
	});

	const panel = list.closest("[data-suggestions]");
	const box = canvasElement.querySelector("[data-composer-box]");

	await expect(
		list.querySelectorAll("[data-suggestion-kind='member']"),
	).toHaveLength(3);

	await expect(list.querySelector("[data-owner-badge]")).not.toBeNull();
	await expect(list.querySelector("[data-user-badge='bot']")).not.toBeNull();
	await expectNoLayoutIssues(list);

	const panelRect = rect(panel);
	const boxRect = rect(box);

	await expect(Math.abs(panelRect.left - boxRect.left)).toBeLessThanOrEqual(1);

	await expect(Math.abs(panelRect.width - boxRect.width)).toBeLessThanOrEqual(
		1,
	);

	await expect(boxRect.top - panelRect.bottom).toBeGreaterThanOrEqual(7);
	await expect(boxRect.top - panelRect.bottom).toBeLessThanOrEqual(9);
	await userEvent.keyboard("{Enter}");

	await waitFor(() =>
		expect(
			field.querySelector("[data-mention-type='member']"),
		).toHaveTextContent("@Lou"),
	);
};

export const DesktopSuggestions: Story = {
	render: () => (
		<DesktopScreen>
			<Composer
				platform="desktop"
				channelName="general"
				sources={suggestionSources}
				typing={<TypingIndicator size="sm" users={typists.slice(0, 2)} />}
				onSend={onSend}
			/>
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		onSend.mockClear();
		await expectSuggestionsAnchored(canvasElement);
		await expect(onSend).not.toHaveBeenCalled();
	},
};

export const MobileSuggestions: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				sources={suggestionSources}
				typing={<TypingIndicator size="sm" users={typists.slice(0, 2)} />}
				onSend={onSend}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		await expectSuggestionsAnchored(canvasElement);
	},
};

const nearLimit = "Crows remember faces. ".repeat(100).slice(0, 1990);

export const DesktopNearLimit: Story = {
	render: () => {
		const [threshold, setThreshold] = createSignal(0.8);

		return (
			<DesktopScreen>
				<label class="flex items-center gap-3 px-4 pb-6 text-sm text-muted-foreground">
					Ring threshold
					<input
						type="range"
						min="0.5"
						max="1"
						step="0.01"
						value={threshold()}
						onInput={(event) => setThreshold(Number(event.currentTarget.value))}
					/>
					<span class="tabular-nums">{Math.round(threshold() * 100)}%</span>
				</label>
				<Composer
					platform="desktop"
					channelName="general"
					defaultValue={nearLimit}
					ringThreshold={threshold()}
					maxLines={4}
					typing={<TypingIndicator size="sm" users={typists.slice(0, 2)} />}
					onSend={onSend}
				/>
			</DesktopScreen>
		);
	},
	play: async ({ canvasElement }) => {
		const ring = canvasElement.querySelector("[data-character-ring]");

		await expect(ring).toHaveAttribute("data-visible");
		await expect(ring).toHaveAttribute("data-tone", "warning");
		await expect(ring).toHaveAccessibleName("58 characters remaining");
	},
};

export const RingThreshold: Story = {
	render: () => (
		<div class="flex items-center gap-4 bg-background p-6">
			<CharacterRing data-testid="low" length={400} />
			<CharacterRing data-testid="above" length={1700} />
			<CharacterRing data-testid="warning" length={1980} />
			<CharacterRing data-testid="over" length={2060} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(canvas.getByTestId("low")).not.toHaveAttribute("data-visible");
		await expect(canvas.getByTestId("above")).toHaveAttribute("data-visible");

		await expect(canvas.getByTestId("above")).toHaveAttribute(
			"data-tone",
			"default",
		);

		await expect(canvas.getByTestId("warning")).toHaveAttribute(
			"data-tone",
			"warning",
		);

		await expect(canvas.getByTestId("over")).toHaveAttribute(
			"data-tone",
			"destructive",
		);

		await expect(canvas.getByTestId("over")).toHaveAccessibleName(
			"12 characters over the limit",
		);
	},
};

export const MobileRing: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				defaultValue={nearLimit}
				maxLines={3}
				onSend={onSend}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		const slot = canvasElement.querySelector("[data-ring-slot]");

		await expect(slot).toHaveAttribute("data-visible");
	},
};

const onEditSave = fn();
const onEditCancel = fn();

export const Editing: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				onSend={onSend}
				editing={{
					value: { text: "The heron left at dawn", facets: [] },
					onSave: (value) => {
						onEditSave(value);

						return true;
					},
					onCancel: onEditCancel,
				}}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const bar = canvasElement.querySelector('[data-composer-bar="edit"]');

		await expect(bar).toHaveAttribute("data-open");

		const editor = canvasElement.querySelector(
			"[data-composer] .ProseMirror",
		) as HTMLElement;

		await waitFor(() =>
			expect(editor).toHaveTextContent("The heron left at dawn"),
		);

		await expect(
			canvas.getByRole("button", { name: "Upload a file" }),
		).toHaveAttribute("aria-disabled", "true");

		await waitFor(() => expect(editor).toHaveFocus());
		await userEvent.keyboard(" again");
		await userEvent.click(canvas.getByRole("button", { name: "Save edit" }));

		await waitFor(() =>
			expect(onEditSave).toHaveBeenCalledWith(
				expect.objectContaining({ text: "The heron left at dawn again" }),
			),
		);

		await expect(onSend).not.toHaveBeenCalled();
	},
};

export const EditingCancelAnimatesOut: Story = {
	render: () => {
		const [editing, setEditing] = createSignal(true);

		return (
			<MobileScreen>
				<div class="px-4 pb-4">
					<Button variant="secondary" onClick={() => setEditing(true)}>
						Edit message
					</Button>
				</div>
				<Composer
					channelName="general"
					class="[--duration-overlay-in:1200ms]"
					onSend={onSend}
					editing={
						editing()
							? {
									value: { text: "The heron left at dawn", facets: [] },
									onSave: () => true,
									onCancel: () => setEditing(false),
								}
							: undefined
					}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-composer-bar="edit"]',
		);

		if (!bar) throw new Error("Missing edit bar");

		const running = () => {
			return bar
				.getAnimations()
				.some((animation) => animation.playState === "running");
		};

		const closes = async () => {
			await expect(bar).toHaveAttribute("data-open");
			await waitFor(() => expect(running()).toBe(false), { timeout: 3000 });
			await expect(bar).toHaveTextContent(/^Editing message$/);

			await userEvent.click(
				canvas.getByRole("button", { name: "Cancel editing" }),
			);

			await expect(bar).not.toHaveAttribute("data-open");
			await expect(running()).toBe(true);
			await expect(bar).toHaveTextContent(/^Editing message$/);
		};

		await closes();
		await userEvent.click(canvas.getByRole("button", { name: "Edit message" }));
		await closes();
	},
};

export const ReplyCancelHoldsName: Story = {
	render: () => {
		const [replyTo, setReplyTo] = createSignal<string | undefined>("Lou");

		return (
			<MobileScreen>
				<Composer
					channelName="general"
					class="[--duration-overlay-in:1200ms]"
					onSend={onSend}
					top={
						<ReplyBar
							open={!!replyTo()}
							name={replyTo()}
							onCancel={() => setReplyTo(undefined)}
						/>
					}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-composer-bar="reply"]',
		);

		if (!bar) throw new Error("Missing reply bar");

		await expect(bar).toHaveTextContent("Replying to Lou");
		await userEvent.click(canvas.getByRole("button", { name: "Cancel reply" }));
		await expect(bar).not.toHaveAttribute("data-open");
		await expect(bar).toHaveTextContent("Replying to Lou");

		await waitFor(() => expect(bar).not.toHaveTextContent("Lou"), {
			timeout: 3000,
		});
	},
};

export const Replying: Story = {
	render: () => {
		const [replying, setReplying] = createSignal(true);

		return (
			<MobileScreen>
				<div class="px-4 pb-4">
					<Button variant="secondary" onClick={() => setReplying(true)}>
						Reply to Lou
					</Button>
				</div>
				<Composer
					channelName="general"
					onSend={onSend}
					onEscape={() => setReplying(false)}
					top={
						<ReplyBar
							open={replying()}
							name="Lou"
							onCancel={() => {
								onCancel();
								setReplying(false);
							}}
						/>
					}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		onCancel.mockClear();

		const canvas = within(canvasElement);
		const bar = canvasElement.querySelector('[data-composer-bar="reply"]');

		await expect(bar).toHaveAttribute("data-open");
		await expect(canvas.getByText("Lou")).toBeInTheDocument();
		await userEvent.click(canvas.getByRole("button", { name: "Cancel reply" }));
		await expect(onCancel).toHaveBeenCalledOnce();
		await expect(bar).not.toHaveAttribute("data-open");
		await expect(bar).toHaveAttribute("inert");
	},
};

const onJumpToReply = fn();

export const ReplyCancelKeepsEditorFocus: Story = {
	render: () => {
		const [replying, setReplying] = createSignal(true);

		return (
			<MobileScreen>
				<Composer
					channelName="general"
					onSend={onSend}
					top={
						<ReplyBar
							open={replying()}
							name="Lou"
							onClick={onJumpToReply}
							onCancel={() => {
								onCancel();
								setReplying(false);
							}}
						/>
					}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		onCancel.mockClear();
		onJumpToReply.mockClear();

		const canvas = within(canvasElement);
		const field = textarea(canvasElement);

		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-composer-bar="reply"]',
		);

		if (!bar) throw new Error("Missing reply bar");

		await userEvent.click(field);
		await waitFor(() => expect(field).toHaveFocus());

		await userEvent.click(
			within(bar).getByRole("button", { name: /^Replying to Lou/ }),
		);

		await expect(onJumpToReply).toHaveBeenCalledOnce();
		await expect(field).toHaveFocus();
		await userEvent.click(canvas.getByRole("button", { name: "Cancel reply" }));
		await expect(onCancel).toHaveBeenCalledOnce();
		await expect(bar).not.toHaveAttribute("data-open");
		await expect(field).toHaveFocus();
	},
};

const DELETED_PING_NOTICE = "The message that pinged you was deleted.";

const CLOSED_THREAD_NOTICE =
	"This thread is closed. Sending a message reopens it.";

export const NoticesWrapOnPhone: Story = {
	name: "Notices wrap on a narrow phone",
	render: () => {
		const [deletedPing, setDeletedPing] = createSignal(true);
		const [closedThread, setClosedThread] = createSignal(true);

		return (
			<div class="flex min-h-screen w-[320px] flex-col justify-end bg-background pt-16 pb-6">
				<Composer
					channelName="general"
					onSend={onSend}
					top={
						<>
							<ComposerBar
								open={closedThread()}
								tone="info"
								kind="closed-thread"
								icon={<ArchiveDownMinimalisticIcon />}
								cancelLabel="Dismiss"
								onCancel={() => setClosedThread(false)}
							>
								{CLOSED_THREAD_NOTICE}
							</ComposerBar>
							<ComposerBar
								open={deletedPing()}
								tone="warning"
								kind="deleted-ping"
								icon={<TrashBinTrashIcon />}
								cancelLabel="Dismiss"
								onCancel={() => setDeletedPing(false)}
							>
								{DELETED_PING_NOTICE}
							</ComposerBar>
							<ReplyBar
								open
								name="A display name long enough to need truncating in the bar"
								onClick={onJumpToReply}
							/>
						</>
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const barOf = (kind: string) => {
			const bar = canvasElement.querySelector<HTMLElement>(
				`[data-composer-bar="${kind}"]`,
			);

			if (!bar) throw new Error(`Missing ${kind} bar`);

			return bar;
		};

		const rowOf = (bar: HTMLElement) => {
			return bar.firstElementChild?.firstElementChild as HTMLElement;
		};

		const deleted = barOf("deleted-ping");
		const closed = barOf("closed-thread");
		const reply = barOf("reply");

		await expectNoLayoutIssues(deleted);
		await expectNoLayoutIssues(closed);
		await expectNoLayoutIssues(reply);

		for (const [bar, copy] of [
			[deleted, DELETED_PING_NOTICE],
			[closed, CLOSED_THREAD_NOTICE],
		] as const) {
			const row = rowOf(bar);

			await expect(row).toHaveAttribute("data-composer-bar-static");
			await expect(row).toHaveTextContent(copy);

			const text = within(row).getByText(copy);

			await expect(getComputedStyle(text).textOverflow).not.toBe("ellipsis");
			await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);

			const lineHeight = Number.parseFloat(getComputedStyle(text).lineHeight);

			await expect(text.getBoundingClientRect().height).toBeGreaterThan(
				lineHeight * 1.5,
			);

			await expect(row.getBoundingClientRect().height).toBeGreaterThan(40);

			const textBox = text.getBoundingClientRect();
			const firstLine = textBox.top + lineHeight / 2;
			const icon = row.firstElementChild as HTMLElement;
			const iconBox = icon.getBoundingClientRect();

			await expect(
				Math.abs(iconBox.top + iconBox.height / 2 - firstLine),
			).toBeLessThanOrEqual(1);

			const dismiss = within(row).getByRole("button", { name: "Dismiss" });
			const dismissBox = dismiss.getBoundingClientRect();

			await expect(
				Math.abs(dismissBox.top + dismissBox.height / 2 - firstLine),
			).toBeLessThanOrEqual(1);

			await expect(dismissBox.bottom).toBeLessThanOrEqual(
				row.getBoundingClientRect().bottom,
			);
		}

		const replyRow = rowOf(reply);

		await expect(replyRow).not.toHaveAttribute("data-composer-bar-static");
		await expect(replyRow.getBoundingClientRect().height).toBe(40);

		const replyText = replyRow.querySelector<HTMLElement>(
			"[data-composer-bar-action] > span",
		);

		if (!replyText) throw new Error("Missing reply text");

		await expect(getComputedStyle(replyText).textOverflow).toBe("ellipsis");

		const expanded = deleted.getBoundingClientRect().height;

		await userEvent.click(
			within(deleted).getByRole("button", { name: "Dismiss" }),
		);

		await expect(deleted).not.toHaveAttribute("data-open");

		await waitFor(
			() => expect(deleted.getBoundingClientRect().height).toBe(0),
			{ timeout: 3000 },
		);

		await expect(expanded).toBeGreaterThan(40);
	},
};

export const ReplyJump: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				onSend={onSend}
				top={
					<ReplyBar
						open
						name="A display name long enough to need truncating in the bar"
						onClick={onJumpToReply}
						onCancel={onCancel}
					/>
				}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		onJumpToReply.mockClear();
		onCancel.mockClear();

		const bar = canvasElement.querySelector<HTMLElement>(
			'[data-composer-bar="reply"]',
		);

		if (!bar) throw new Error("Missing reply bar");

		const jump = within(bar).getByRole("button", {
			name: /^Replying to A display name/,
		});

		await expectNoLayoutIssues(bar);

		const barRect = bar.getBoundingClientRect();
		const jumpRect = jump.getBoundingClientRect();

		await expect(jumpRect.height).toBe(
			(jump.parentElement as HTMLElement).clientHeight,
		);

		await expect(jumpRect.right).toBeLessThanOrEqual(barRect.right);
		jump.focus({ focusVisible: true } as FocusOptions);

		await expect(Number.parseFloat(getComputedStyle(jump).outlineWidth)).toBe(
			2,
		);

		await expect(focusRingClip(jump)).toBeUndefined();
		jump.blur();
		await userEvent.click(jump);
		await expect(onJumpToReply).toHaveBeenCalledOnce();
		await expect(onCancel).not.toHaveBeenCalled();

		await userEvent.click(
			within(bar).getByRole("button", { name: "Cancel reply" }),
		);

		await expect(onCancel).toHaveBeenCalledOnce();
		await expect(onJumpToReply).toHaveBeenCalledOnce();
	},
};

export const Typing: Story = {
	render: () => (
		<div class="flex flex-col gap-4 bg-card p-6 [--typing-ring:var(--card)]">
			<For each={[1, 2, 3, 4]}>
				{(count) => <TypingIndicator users={typists.slice(0, count)} />}
			</For>
			<TypingIndicator size="sm" users={typists.slice(0, 2)} />
			<TypingIndicator users={[]} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const statuses = canvas.getAllByRole("status");

		await expect(statuses[0]).toHaveTextContent("Username is typing...");

		await expect(statuses[1]).toHaveTextContent(
			"Username and Lou are typing...",
		);

		await expect(statuses[2]).toHaveTextContent("Several people are typing...");
		await expect(statuses[3]).toHaveTextContent("Several people are typing...");

		const empty = canvasElement.querySelectorAll("[data-typing-indicator]")[5];

		await expect(empty).not.toHaveAttribute("data-active");
	},
};

const rect = (element: Element | null) => {
	if (!element) throw new Error("Element missing");

	return element.getBoundingClientRect();
};

const textStart = (field: HTMLElement) => {
	return (
		rect(field).left + Number.parseFloat(getComputedStyle(field).paddingLeft)
	);
};

const expectTypingAligned = async (canvasElement: HTMLElement) => {
	const field = textarea(canvasElement);
	const names = canvasElement.querySelector("[data-typing-names]");
	const avatars = canvasElement.querySelector("[data-typing-avatars]");
	const upload = canvasElement.querySelector("[data-composer-upload]");

	await waitFor(() =>
		expect(Math.abs(rect(names).left - textStart(field))).toBeLessThanOrEqual(
			1,
		),
	);

	const avatarBox = rect(avatars);
	const uploadBox = rect(upload);

	await expect(
		Math.abs(
			avatarBox.left +
				avatarBox.width / 2 -
				(uploadBox.left + uploadBox.width / 2),
		),
	).toBeLessThanOrEqual(1);

	await expect(Math.abs(avatarBox.width - uploadBox.width)).toBeLessThanOrEqual(
		1,
	);

	const overlay = canvasElement.querySelector<HTMLElement>(
		"[data-composer-typing]",
	);

	const box = canvasElement.querySelector("[data-composer-anchor]");

	if (!overlay) throw new Error("Typing overlay missing");

	await expect(getComputedStyle(overlay).position).toBe("absolute");

	await expect(
		Math.abs(rect(overlay).bottom - rect(box).top),
	).toBeLessThanOrEqual(0.5);

	const fade = getComputedStyle(overlay).backgroundImage;

	await expect(fade).toContain("rgb");
	await expect(fade).not.toMatch(/oklab|oklch|color-mix/);
};

export const DesktopTypingAlignment: Story = {
	render: () => (
		<DesktopScreen>
			<Composer
				platform="desktop"
				channelName="general"
				onSend={onSend}
				typing={<TypingIndicator size="sm" users={typists.slice(0, 2)} />}
			/>
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		await expectTypingAligned(canvasElement);
	},
};

export const MobileTypingAlignment: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				onSend={onSend}
				typing={<TypingIndicator size="sm" users={typists.slice(0, 3)} />}
			/>
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		await expectTypingAligned(canvasElement);
	},
};

export const DesktopIconsFlushRight: Story = {
	render: () => {
		const [value, setValue] = createSignal("Short message");

		return (
			<DesktopScreen>
				<div class="px-4">
					<Button
						variant="secondary"
						onClick={() =>
							setValue((current) =>
								current.length > 100 ? "Short message" : nearLimit,
							)
						}
					>
						Toggle near limit
					</Button>
				</div>
				<Composer
					platform="desktop"
					channelName="general"
					value={value()}
					onChange={(next) => setValue(next.text)}
					maxLines={3}
					onSend={onSend}
				/>
			</DesktopScreen>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const box = canvasElement.querySelector("[data-composer-box]");
		const emoji = canvas.getByRole("button", { name: "Add an emoji" });
		const slot = canvasElement.querySelector("[data-ring-slot]");

		const innerRight = () => {
			const boxRect = rect(box);

			return boxRect.right - 1 - 12;
		};

		await expect(slot).not.toHaveAttribute("data-visible");

		await expect(
			Math.abs(rect(emoji).right - innerRight()),
		).toBeLessThanOrEqual(1);

		await userEvent.click(
			canvas.getByRole("button", { name: "Toggle near limit" }),
		);

		await expect(slot).toHaveAttribute("data-visible");

		await waitFor(() =>
			expect(Math.abs(rect(slot).right - innerRight())).toBeLessThanOrEqual(1),
		);

		await waitFor(() =>
			expect(
				Math.abs(rect(emoji).right - (innerRight() - 32 - 12)),
			).toBeLessThanOrEqual(1),
		);
	},
};

let linkPreviewEditor: RichEditorHandle | undefined;

const LinkPreviewHost = (props: {
	platform: "mobile" | "desktop";
	initial?: boolean;
}) => {
	const [show, setShow] = createSignal(props.initial ?? true);
	const Screen = props.platform === "desktop" ? DesktopScreen : MobileScreen;

	return (
		<Screen>
			<div data-testid="link-preview-host">
				<Composer
					platform={props.platform}
					channelName="general"
					onSend={onSend}
					linkPreviews={show()}
					onLinkPreviewsChange={setShow}
					editorRef={(handle) => {
						linkPreviewEditor = handle;
					}}
				/>
			</div>
		</Screen>
	);
};

const linkPreviewSlot = (canvasElement: HTMLElement) => {
	return canvasElement.querySelector("[data-link-preview-slot]") as HTMLElement;
};

const playLinkPreviewToggle = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const slot = linkPreviewSlot(canvasElement);
	const emoji = canvas.getByRole("button", { name: "Add an emoji" });
	const restingEmoji = rect(emoji).left;

	await expect(slot).not.toHaveAttribute("data-visible");
	await expect(slot).toHaveAttribute("inert");

	const field = textarea(canvasElement);

	await userEvent.click(field);
	await userEvent.keyboard("Field notes https://example.com/notes ");
	await waitFor(() => expect(slot).toHaveAttribute("data-visible"));
	await expect(slot).not.toHaveAttribute("inert");

	await waitFor(() =>
		expect(Math.abs(rect(emoji).left - restingEmoji)).toBeLessThanOrEqual(1),
	);

	const hide = canvas.getByRole("button", { name: "Hide link previews" });

	await userEvent.click(hide);
	await expect(document.activeElement).toBe(field);

	const showButton = canvas.getByRole("button", { name: "Show link previews" });

	await expect(showButton).toHaveAttribute("data-off");
	await waitFor(() => expect(rect(slot).width).toBeCloseTo(32, 0));
	await expectNoLayoutIssues(canvas.getByTestId("link-preview-host"));
	await userEvent.click(showButton);

	await expect(
		canvas.getByRole("button", { name: "Hide link previews" }),
	).not.toHaveAttribute("data-off");

	linkPreviewEditor?.setValue("");
	await waitFor(() => expect(slot).not.toHaveAttribute("data-visible"));
	await expect(slot).toHaveAttribute("inert");
};

export const DesktopLinkPreviewToggle: Story = {
	render: () => <LinkPreviewHost platform="desktop" />,
	play: async ({ canvasElement }) => playLinkPreviewToggle(canvasElement),
};

export const MobileLinkPreviewToggle: Story = {
	render: () => <LinkPreviewHost platform="mobile" />,
	play: async ({ canvasElement }) => playLinkPreviewToggle(canvasElement),
};

export const LinkPreviewsStartOff: Story = {
	render: () => <LinkPreviewHost platform="desktop" initial={false} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(textarea(canvasElement));
		await userEvent.keyboard("See https://example.com/notes ");

		await waitFor(() =>
			expect(linkPreviewSlot(canvasElement)).toHaveAttribute("data-visible"),
		);

		await expect(
			canvas.getByRole("button", { name: "Show link previews" }),
		).toBeVisible();

		await expectNoLayoutIssues(canvas.getByTestId("link-preview-host"));
	},
};

export const LinkPreviewToggleHiddenWithoutSetting: Story = {
	render: () => (
		<DesktopScreen>
			<Composer platform="desktop" channelName="general" onSend={onSend} />
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		await userEvent.click(textarea(canvasElement));
		await userEvent.keyboard("Field notes https://example.com/notes ");
		await new Promise((resolve) => setTimeout(resolve, 100));

		await expect(linkPreviewSlot(canvasElement)).not.toHaveAttribute(
			"data-visible",
		);
	},
};

let editorHandle: RichEditorHandle | undefined;

const liveStart = "Crows remember faces. ".repeat(100).slice(0, 2040);

export const RingLiveTyping: Story = {
	render: () => (
		<DesktopScreen>
			<Composer
				platform="desktop"
				channelName="general"
				defaultValue={liveStart}
				maxLines={3}
				onSend={onSend}
			/>
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		const ring = canvasElement.querySelector("[data-character-ring]");
		const count = canvasElement.querySelector("[data-ring-count]");
		const progress = canvasElement.querySelector("[data-ring-progress]");

		await expect(ring).toHaveAttribute("data-visible");
		await expect(count).toHaveTextContent("8");

		const warmColor = getComputedStyle(progress as Element).stroke;

		await userEvent.click(textarea(canvasElement));
		editorHandle?.focus("end");
		await userEvent.keyboard("abc");
		await expect(count).toHaveTextContent("5");
		await userEvent.keyboard("abcdef");
		await expect(count).toHaveTextContent("-1");
		await expect(ring).toHaveAttribute("data-tone", "destructive");
		await expect(ring).toHaveAttribute("data-intensity", "1.00");

		await waitFor(() =>
			expect(getComputedStyle(progress as Element).stroke).not.toBe(warmColor),
		);
	},
};

export const RingIntensity: Story = {
	render: () => (
		<div class="flex items-center gap-4 bg-background p-6">
			<For each={[1640, 1760, 1880, 1960, 2000, 2030, 2048, 2060]}>
				{(length) => (
					<CharacterRing data-testid={`ring-${length}`} length={length} />
				)}
			</For>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const intensity = (length: number) => {
			return Number(
				canvas.getByTestId(`ring-${length}`).getAttribute("data-intensity"),
			);
		};

		await expect(intensity(1640)).toBeLessThan(intensity(1880));
		await expect(intensity(1880)).toBeLessThan(intensity(2030));
		await expect(intensity(2048)).toBe(1);

		const arcShare = (length: number) => {
			const arc = canvas
				.getByTestId(`ring-${length}`)
				.querySelector("[data-ring-progress]") as SVGCircleElement;

			const circumference = Number(arc.getAttribute("stroke-dasharray"));
			const offset = Number(arc.getAttribute("stroke-dashoffset"));

			return (circumference - offset) / circumference;
		};

		await expect(arcShare(1640)).toBeCloseTo(0, 2);
		await expect(arcShare(1760)).toBeGreaterThan(arcShare(1640));
		await expect(arcShare(1880)).toBeGreaterThan(arcShare(1760));
		await expect(arcShare(2030)).toBeGreaterThan(arcShare(1880));
		await expect(arcShare(1880)).toBeCloseTo(intensity(1880), 2);
		await expect(arcShare(2048)).toBeCloseTo(1, 5);
		await expect(arcShare(2060)).toBeCloseTo(1, 5);

		await expect(canvas.getByTestId("ring-1960")).toHaveAttribute(
			"data-tone",
			"warning",
		);

		await expect(canvas.getByTestId("ring-1760")).toHaveAttribute(
			"data-tone",
			"default",
		);
	},
};

const RING_STEPS = [1500, 1700, 1990, 2050, 1700];

export const RingThresholdCrossing: Story = {
	render: () => {
		const [step, setStep] = createSignal(0);

		return (
			<div class="flex items-center gap-4 bg-background p-6">
				<CharacterRing data-testid="ring" length={RING_STEPS[step()]} />
				<Button
					variant="secondary"
					onClick={() => setStep((index) => (index + 1) % RING_STEPS.length)}
				>
					Next length
				</Button>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const ring = canvas.getByTestId("ring");

		const glyph = () => {
			return ring.querySelector("svg") as SVGSVGElement;
		};

		const arc = () => {
			return ring.querySelector("[data-ring-progress]") as SVGCircleElement;
		};

		const next = () => {
			return userEvent.click(
				canvas.getByRole("button", { name: "Next length" }),
			);
		};

		await expect(ring).not.toHaveAttribute("data-visible");
		await next();
		await expect(ring).toHaveAttribute("data-visible");
		await expect(arc().getAnimations().length).toBeGreaterThan(0);
		await next();
		await expect(ring).toHaveAttribute("data-crossed", "warning");
		await expect(glyph().getAnimations().length).toBeGreaterThan(0);
		await next();
		await expect(ring).toHaveAttribute("data-tone", "destructive");
		await expect(ring).toHaveAttribute("data-crossed", "destructive");
		await next();
		await expect(ring).toHaveAttribute("data-tone", "default");
		await expect(ring).toHaveAttribute("data-crossed", "destructive");
	},
};

export const RingFullCircle: Story = {
	render: () => (
		<div class="flex items-center gap-4 bg-background p-6">
			<CharacterRing data-testid="full" length={CHARACTER_LIMIT} />
			<CharacterRing data-testid="small" length={CHARACTER_LIMIT * 0.9} />
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		for (const id of ["full", "small"]) {
			const arc = canvas
				.getByTestId(id)
				.querySelector("[data-ring-progress]") as SVGCircleElement;

			await expect(arc).not.toHaveAttribute("vector-effect");

			await expect(arc.getAttribute("stroke-dasharray")).toBe(
				arc.getAttribute("pathLength"),
			);
		}

		const full = canvas
			.getByTestId("full")
			.querySelector("[data-ring-progress]") as SVGCircleElement;

		await expect(Number(full.getAttribute("stroke-dashoffset"))).toBe(0);
	},
};

export const RingCountsBytes: Story = {
	render: () => (
		<Composer
			channelName="general"
			onSend={onSend}
			defaultValue={"\u00fc".repeat(1100)}
		/>
	),
	play: async ({ canvasElement }) => {
		const ring = await waitFor(
			() => {
				const element = canvasElement.querySelector("[data-character-ring]");

				if (!element) throw new Error("no ring");

				return element;
			},
			{ timeout: 3000 },
		);

		await waitFor(
			() => expect(ring).toHaveAttribute("data-tone", "destructive"),
			{
				timeout: 3000,
			},
		);
	},
};

export const MobileWithTyping: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="general"
				onSend={onSend}
				typing={<TypingIndicator size="sm" users={typists.slice(0, 2)} />}
			/>
		</MobileScreen>
	),
};

const onRemove = fn();

export const Attachments: Story = {
	render: () => {
		const [items, setItems] = createSignal<PendingAttachment[]>([
			{
				id: "1",
				name: "kingfisher.png",
				size: 482_133,
				previewSrc: storyImages.tealIcon(),
			},
			{
				id: "2",
				name: "canal.jpg",
				size: 2_310_000,
				previewSrc: storyImages.amberIcon(),
				progress: 0.42,
			},
			{ id: "3", name: "crow-notes.pdf", size: 81_920 },
			{ id: "4", name: "sandwich.mov", size: 18_400_000, failed: true },
		]);

		return (
			<MobileScreen>
				<Composer
					channelName="general"
					hasAttachments={items().length > 0}
					onSend={onSend}
					top={
						<AttachmentTray
							items={items()}
							max={10}
							onRemove={(id) => {
								onRemove(id);
								setItems((current) => current.filter((item) => item.id !== id));
							}}
						/>
					}
				/>
			</MobileScreen>
		);
	},
	play: async ({ canvasElement }) => {
		onRemove.mockClear();

		const canvas = within(canvasElement);

		await expect(canvas.getByText("4/10 attachments")).toBeInTheDocument();

		await expect(canvas.getByRole("progressbar")).toHaveAttribute(
			"aria-valuenow",
			"42",
		);

		await expect(
			canvas.getByRole("button", { name: "Send message" }),
		).toBeEnabled();

		await userEvent.click(
			canvas.getByRole("button", { name: "Remove crow-notes.pdf" }),
		);

		await expect(onRemove).toHaveBeenCalledWith("3");
		await expect(canvas.getByText("3/10 attachments")).toBeInTheDocument();
	},
};

export const AttachmentSpoilers: Story = {
	render: () => {
		const [items, setItems] = createSignal<PendingAttachment[]>([
			{
				id: "1",
				name: "plot-twist.png",
				size: 482_133,
				previewSrc: storyImages.tealIcon(),
			},
			{ id: "2", name: "finale-notes.pdf", size: 81_920, spoiler: true },
			{ id: "3", name: "broken.mov", size: 18_400_000, failed: true },
		]);

		return (
			<div class="w-[402px] p-4" data-testid="spoiler-tray-host">
				<AttachmentTray
					items={items()}
					onToggleSpoiler={(id) =>
						setItems((list) =>
							list.map((item) =>
								item.id === id ? { ...item, spoiler: !item.spoiler } : item,
							),
						)
					}
					onRemove={(id) =>
						setItems((list) => list.filter((item) => item.id !== id))
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expectNoLayoutIssues(canvas.getByTestId("spoiler-tray-host"));

		await expect(
			canvas.getByRole("button", { name: "Mark plot-twist.png as a spoiler" }),
		).toHaveAttribute("aria-pressed", "false");

		await expect(
			canvas.getByRole("button", {
				name: "Mark finale-notes.pdf as a spoiler",
			}),
		).toHaveAttribute("aria-pressed", "true");

		await expect(
			canvas.queryByRole("button", { name: "Mark broken.mov as a spoiler" }),
		).toBeNull();

		await userEvent.click(
			canvas.getByRole("button", { name: "Mark plot-twist.png as a spoiler" }),
		);

		await expect(
			canvas.getByRole("button", { name: "Mark plot-twist.png as a spoiler" }),
		).toHaveAttribute("aria-pressed", "true");

		await expect(
			canvasElement.querySelectorAll("li[data-spoiler]"),
		).toHaveLength(2);
	},
};

const onAltChange = fn();

export const AttachmentAltText: Story = {
	render: () => {
		const [items, setItems] = createSignal<PendingAttachment[]>([
			{
				id: "1",
				name: "kingfisher.png",
				size: 482_133,
				previewSrc: storyImages.tealIcon(),
			},
			{
				id: "2",
				name: "canal.jpg",
				size: 2_310_000,
				previewSrc: storyImages.amberIcon(),
				alt: "A canal at dusk with two narrowboats",
			},
			{ id: "3", name: "crow-notes.pdf", size: 81_920 },
		]);

		return (
			<div class="w-[402px] p-4" data-testid="alt-tray-host">
				<AttachmentTray
					items={items()}
					onToggleSpoiler={(id) =>
						setItems((list) =>
							list.map((item) =>
								item.id === id ? { ...item, spoiler: !item.spoiler } : item,
							),
						)
					}
					onAltChange={(id, alt) => {
						onAltChange(id, alt);

						setItems((list) =>
							list.map((item) =>
								item.id === id ? { ...item, alt: alt || undefined } : item,
							),
						);
					}}
					onRemove={(id) =>
						setItems((list) => list.filter((item) => item.id !== id))
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		onAltChange.mockClear();

		const canvas = within(canvasElement);
		const body = within(document.body);

		await expectNoLayoutIssues(canvas.getByTestId("alt-tray-host"));

		const tile = canvasElement.querySelector<HTMLElement>(
			"li .rounded-control",
		) as HTMLElement;

		await expect(Math.round(tile.getBoundingClientRect().width)).toBe(80);

		await expect(
			canvas.queryByRole("button", { name: /alt text .*crow-notes\.pdf/ }),
		).toBeNull();

		const spoiler = canvas
			.getByRole("button", { name: "Mark kingfisher.png as a spoiler" })
			.getBoundingClientRect();

		const alt = canvas
			.getByRole("button", { name: "Add alt text to kingfisher.png" })
			.getBoundingClientRect();

		await expect(alt.left).toBeGreaterThanOrEqual(spoiler.right + 4);

		await expect(
			canvasElement.querySelectorAll('img[alt="kingfisher.png"]'),
		).toHaveLength(0);

		await userEvent.click(
			canvas.getByRole("button", { name: "Add alt text to kingfisher.png" }),
		);

		const dialog = await body.findByRole("dialog", { name: "Add alt text" });

		await userEvent.type(
			within(dialog).getByRole("textbox", { name: "Alt text" }),
			"A kingfisher on a branch",
		);

		await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

		await waitFor(() =>
			expect(body.queryByRole("dialog", { name: "Add alt text" })).toBeNull(),
		);

		await expect(onAltChange).toHaveBeenCalledWith(
			"1",
			"A kingfisher on a branch",
		);

		await expect(
			await canvas.findByRole("button", {
				name: "Edit alt text for kingfisher.png",
			}),
		).toHaveAttribute("data-has-alt");
	},
};

export const Disabled: Story = {
	render: () => (
		<MobileScreen>
			<Composer
				channelName="announcements"
				disabled
				disabledReason="Only moderators can post in this channel."
			/>
		</MobileScreen>
	),
};

const DisabledHeightPair = (props: { platform: "mobile" | "desktop" }) => {
	const Screen = props.platform === "desktop" ? DesktopScreen : MobileScreen;

	return (
		<Screen>
			<div data-pair="enabled">
				<Composer platform={props.platform} channelName="general" />
			</div>
			<div data-pair="disabled">
				<Composer
					platform={props.platform}
					channelName="announcements"
					disabled
					disabledReason="You can't post in this channel."
				/>
			</div>
		</Screen>
	);
};

const boxHeight = (root: HTMLElement, pair: string) => {
	const box = root.querySelector(`[data-pair="${pair}"] [data-composer-box]`);

	return box?.getBoundingClientRect().height ?? 0;
};

const expectMatchingHeights = async (root: HTMLElement) => {
	await waitFor(() => expect(boxHeight(root, "enabled")).toBeGreaterThan(0));
	await expect(boxHeight(root, "disabled")).toBe(boxHeight(root, "enabled"));
};

export const DisabledHeightDesktop: Story = {
	render: () => <DisabledHeightPair platform="desktop" />,
	play: async ({ canvasElement }) => {
		await expectMatchingHeights(canvasElement);
		await expectNoLayoutIssues(canvasElement);
	},
};

export const DisabledHeightMobile: Story = {
	render: () => <DisabledHeightPair platform="mobile" />,
	play: async ({ canvasElement }) => {
		await expectMatchingHeights(canvasElement);
		await expectNoLayoutIssues(canvasElement);
	},
};

export const TrayRetry: Story = {
	render: () => {
		const [items, setItems] = createSignal<PendingAttachment[]>([
			{ id: "a", name: "trail-map.png", failed: true },
			{ id: "b", name: "notes.pdf", progress: 0.4 },
		]);

		const [retried, setRetried] = createSignal(0);

		return (
			<div class="w-[402px] p-4" data-testid="tray-host">
				<AttachmentTray
					items={items()}
					onRetry={(id) => {
						setRetried((count) => count + 1);

						setItems((list) =>
							list.map((item) =>
								item.id === id ? { ...item, failed: false, progress: 0 } : item,
							),
						);
					}}
					onRemove={(id) =>
						setItems((list) => list.filter((item) => item.id !== id))
					}
				/>
				<output data-testid="retried">{retried()}</output>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const retry = canvas.getByRole("button", {
			name: "Upload failed, retry trail-map.png",
		});

		await expectNoLayoutIssues(canvas.getByTestId("tray-host"));
		await userEvent.click(retry);
		await expect(canvas.getByTestId("retried")).toHaveTextContent("1");

		await expect(
			canvas.queryByRole("button", {
				name: "Upload failed, retry trail-map.png",
			}),
		).toBeNull();
	},
};

const LimitedComposer = (props: { platform: "mobile" | "desktop" }) => {
	const [slowDown, setSlowDown] = createSignal(false);

	return (
		<>
			<Composer
				platform={props.platform}
				channelName="general"
				limited
				defaultValue="One more thing"
				onSend={() => {
					setSlowDown(true);

					return false;
				}}
			/>
			<SlowDownDialog open={slowDown()} onOpenChange={setSlowDown} />
		</>
	);
};

const expectLimitedBox = async (canvasElement: HTMLElement) => {
	const box = canvasElement.querySelector("[data-composer-box]") as HTMLElement;

	await expect(box).toHaveAttribute("data-limited");

	const probe = document.createElement("div");

	probe.className = "border border-destructive";
	box.append(probe);

	const destructive = getComputedStyle(probe).borderTopColor;

	probe.remove();

	await waitFor(() =>
		expect(getComputedStyle(box).borderTopColor).toBe(destructive),
	);

	await expect(within(canvasElement).getByRole("status")).toHaveTextContent(
		"You're sending messages too fast.",
	);
};

const expectSlowDown = async (canvasElement: HTMLElement) => {
	const body = within(document.body);
	const dialog = await body.findByRole("dialog", { name: "Slow down!" });

	await expect(dialog).toHaveTextContent(
		"You're sending messages too fast. Wait a moment, then send again.",
	);

	const ok = within(dialog).getByRole("button", { name: "OK" });

	await waitFor(() => expect(ok).toHaveFocus());
	await expectNoLayoutIssues(dialog);
	await userEvent.click(ok);
	await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
	await expect(textarea(canvasElement)).toHaveTextContent("One more thing");
};

export const MobileLimited: Story = {
	render: () => (
		<MobileScreen>
			<LimitedComposer platform="mobile" />
		</MobileScreen>
	),
	play: async ({ canvasElement }) => {
		await expectLimitedBox(canvasElement);

		const send = within(canvasElement).getByRole("button", {
			name: "Send message",
		});

		await expect(send).toHaveAttribute("data-limited");
		await userEvent.click(send);
		await expectSlowDown(canvasElement);
	},
};

export const DesktopLimited: Story = {
	render: () => (
		<DesktopScreen>
			<LimitedComposer platform="desktop" />
		</DesktopScreen>
	),
	play: async ({ canvasElement }) => {
		await expectLimitedBox(canvasElement);
		await userEvent.click(textarea(canvasElement));
		await userEvent.keyboard("{Enter}");
		await expectSlowDown(canvasElement);
	},
};
