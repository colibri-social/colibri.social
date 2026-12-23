import { createRoot, createSignal, For, Show } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { createSwipe } from "../../utils/gestures/swipe";
import { type Haptics, HapticsProvider } from "../../utils/haptics";
import { Button } from "../Button/Button";
import {
	MessageContextMenu,
	MessageMenuItems,
} from "../ContextMenu/MessageMenu";
import { CustomEmojiImage } from "../Emoji/Emoji";
import { chatLayoutVars } from "../Message/layout";
import { MessageRow } from "../Message/MessageRow";
import { ReactionsViewer } from "../ReactionsViewer/ReactionsViewer";
import { MessageActionsDrawer } from "./MessageActionsDrawer";
import { MessageGestures } from "./MessageGestures";
import { MessageToolbar } from "./MessageToolbar";
import { type Reaction, ReactionBar } from "./ReactionBar";
import { REPLY_SWIPE_THRESHOLD, SwipeToReply } from "./SwipeToReply";

const meta = {
	title: "Messaging/Message actions",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const iphone = { viewport: { defaultViewport: "iphone" } };

const haptics = {
	impact: fn(),
	selection: fn(),
	notification: fn(),
} satisfies Haptics;

const StandInRow = (props: { text: string }) => {
	return (
		<div class="flex gap-3 px-4 py-2">
			<div class="size-10 shrink-0 rounded-full bg-muted" />
			<div class="flex min-w-0 flex-col">
				<span class="text-sm font-semibold">Lou</span>
				<span class="text-base">{props.text}</span>
			</div>
		</div>
	);
};

const touch = (
	type: string,
	target: Element,
	x: number,
	y = 20,
	extra: PointerEventInit = {},
) => {
	return target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			pointerType: "touch",
			pointerId: 1,
			isPrimary: true,
			clientX: x,
			clientY: y,
			...extra,
		}),
	);
};

const onToggle = fn();
const onAdd = fn();
const onShowReactors = fn();

export const Reactions: Story = {
	render: () => {
		const [reactions, setReactions] = createSignal<Reaction[]>([
			{ emoji: "🐦", count: 3, reactors: ["Lou", "Ana", "Ben"] },
			{ emoji: "👀", count: 1, mine: true, reactors: ["You"] },
			{ emoji: "🔥", count: 12, reactors: ["Ana", "Ben", "Cam"] },
		]);

		const toggle = (emoji: string, mine: boolean) => {
			onToggle(emoji, mine);

			setReactions((list) =>
				list.map((item) =>
					item.emoji === emoji
						? { ...item, mine: !mine, count: item.count + (mine ? -1 : 1) }
						: item,
				),
			);
		};

		return (
			<div class="min-h-screen bg-background p-4">
				<ReactionBar
					reactions={reactions()}
					onToggle={toggle}
					onAdd={onAdd}
					onShowReactors={onShowReactors}
				/>
			</div>
		);
	},
	parameters: iphone,
	play: async ({ canvasElement }) => {
		onToggle.mockClear();
		onAdd.mockClear();

		const canvas = within(canvasElement);
		const bird = canvas.getByRole("button", { name: "🐦 3" });

		await expect(bird).toHaveAttribute("aria-pressed", "false");

		for (const chip of canvasElement.querySelectorAll("[data-reaction]")) {
			await expect(getComputedStyle(chip).color).toMatch(/^rgba?\(/);
		}

		await expect(
			canvasElement.querySelectorAll('[data-reaction] [data-emoji="unicode"]'),
		).toHaveLength(3);

		for (const glyph of canvasElement.querySelectorAll(
			'[data-reaction] [data-emoji="unicode"]',
		)) {
			const slot = glyph.parentElement as HTMLElement;

			await expect(getComputedStyle(slot).overflow).toBe("visible");
		}

		const others = ["👀", "🔥"].map(
			(emoji) =>
				canvasElement.querySelector(
					`[data-reaction="${emoji}"]`,
				) as HTMLElement,
		);

		const othersBefore = others.map((chip) => chip.firstElementChild);

		await userEvent.click(bird);
		await expect(onToggle).toHaveBeenCalledWith("🐦", false);

		await expect(bird.getAnimations({ subtree: true }).length).toBeGreaterThan(
			0,
		);

		for (const [index, chip] of others.entries()) {
			await expect(chip.getAnimations({ subtree: true }).length).toBe(0);
			await expect(chip.isConnected).toBe(true);
			await expect(chip.firstElementChild).toBe(othersBefore[index]);
		}

		const toggled = await canvas.findByRole("button", { name: "🐦 4" });

		await expect(toggled).toHaveAttribute("aria-pressed", "true");
		await expect(toggled).toHaveAttribute("data-mine");
		await userEvent.click(toggled);
		await expect(onToggle).toHaveBeenLastCalledWith("🐦", true);

		await expect(
			await canvas.findByRole("button", { name: "🐦 3" }),
		).toHaveAttribute("aria-pressed", "false");

		await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
		await expect(onAdd).toHaveBeenCalledTimes(1);
		onShowReactors.mockClear();

		const fire = canvas.getByRole("button", { name: "🔥 12" });
		const rect = fire.getBoundingClientRect();

		touch("pointerdown", fire, rect.left + 8, rect.top + 8);

		await waitFor(() =>
			expect(fire.querySelector("[data-ripple-wave]")).not.toBeNull(),
		);

		await new Promise((resolve) => setTimeout(resolve, 500));
		touch("pointerup", fire, rect.left + 8, rect.top + 8);
		await expect(onShowReactors).toHaveBeenCalledWith("🔥");
	},
};

const tooltipReactors = (names: string[]) => {
	return names.map((name) => ({ id: name.toLowerCase(), name }));
};

const tooltipReactions = [
	{
		emoji: "🐦",
		name: "bird",
		reactors: tooltipReactors(["Lou", "Ana", "Ben"]),
	},
	{
		emoji: "🔥",
		name: "fire",
		reactors: tooltipReactors(["Lou", "Ana", "Ben", "Cy", "Dee"]),
	},
];

const ReactionTooltipHarness = () => {
	const [open, setOpen] = createSignal(false);
	const [active, setActive] = createSignal<string>();

	return (
		<div class="min-h-screen bg-background p-4">
			<ReactionBar
				reactions={tooltipReactions.map((reaction) => ({
					emoji: reaction.emoji,
					label: reaction.name,
					count: reaction.reactors.length,
					reactors: reaction.reactors.map((reactor) => reactor.name),
				}))}
				onToggle={() => {}}
				onShowReactors={(emoji) => {
					setActive(emoji);
					setOpen(true);
				}}
			/>
			<ReactionsViewer
				platform="desktop"
				open={open()}
				onOpenChange={setOpen}
				reactions={tooltipReactions.map((reaction) => ({
					...reaction,
					count: reaction.reactors.length,
				}))}
				active={active()}
				onActiveChange={setActive}
			/>
		</div>
	);
};

export const ReactionTooltip: Story = {
	render: () => <ReactionTooltipHarness />,
	play: async ({ canvasElement }) => {
		const chip = within(canvasElement).getByRole("button", { name: "bird 3" });

		document.body.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
		);

		await userEvent.hover(chip);

		const tooltip = await screen.findByRole("tooltip", {}, { timeout: 2000 });

		await expect(tooltip).toHaveTextContent(
			"Lou, Ana, and Ben reacted with :bird:",
		);

		const emoji = tooltip.querySelector<HTMLElement>(
			"[data-reaction-tooltip-emoji]",
		);

		const text = tooltip.lastElementChild as HTMLElement | null;

		await expect(emoji?.offsetWidth).toBe(40);
		await expect(emoji?.offsetHeight).toBe(40);

		await expect(text?.offsetLeft).toBeGreaterThanOrEqual(
			(emoji?.offsetLeft ?? 0) + 40,
		);

		await userEvent.unhover(chip);

		const overflowChip = within(canvasElement).getByRole("button", {
			name: "fire 5",
		});

		await userEvent.hover(overflowChip);

		await waitFor(() =>
			expect(screen.getByRole("tooltip")).toHaveTextContent(
				"Lou, Ana, Ben, and 2 others reacted with :fire:",
			),
		);

		const others = await screen.findByRole("button", { name: "2 others" });

		await expect(getComputedStyle(others).textDecorationLine).toBe("underline");

		await userEvent.click(others);

		const dialog = await screen.findByRole("dialog", { name: "Reactions" });

		await expect(
			within(dialog).getByRole("tab", { name: ":fire:, 5 reactions" }),
		).toHaveAttribute("aria-selected", "true");

		await waitFor(() =>
			expect(dialog.querySelector("[data-reactor='dee']")).toBeVisible(),
		);

		await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	},
};

const reactionEmojiImage = (color: string) => {
	return `data:image/svg+xml,${encodeURIComponent(
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="${color}"/></svg>`,
	)}`;
};

const brokenReactionRefresh = fn();

export const CustomReactionPlaceholder: Story = {
	render: () => {
		const [panda, setPanda] = createSignal("/expired-sadpanda.png");

		const sources: Record<string, () => string | undefined> = {
			":blobcat:": () => reactionEmojiImage("#9c66ff"),
			":sadpanda:": panda,
			":pending:": () => undefined,
		};

		return (
			<div class="min-h-screen bg-background p-4">
				<ReactionBar
					reactions={[
						{ emoji: ":blobcat:", label: "blobcat", count: 4 },
						{
							emoji: ":sadpanda:",
							label: "sadpanda",
							count: 12,
							reactors: ["Lou", "Ana"],
						},
						{ emoji: ":pending:", label: "pending", count: 1, mine: true },
					]}
					onToggle={() => {}}
					renderEmoji={(emoji) => (
						<CustomEmojiImage
							src={sources[emoji]?.()}
							name={emoji.slice(1, -1)}
							size={16}
							onError={async (src) => {
								brokenReactionRefresh(src);
								setPanda(reactionEmojiImage("#2c2c2c"));

								return true;
							}}
						/>
					)}
				/>
			</div>
		);
	},
	parameters: iphone,
	play: async ({ canvasElement }) => {
		brokenReactionRefresh.mockClear();

		const canvas = within(canvasElement);

		await expect(canvasElement.textContent).not.toContain(":sadpanda:");
		await expect(canvasElement.textContent).not.toContain(":pending:");

		const pending = canvasElement.querySelector<HTMLElement>(
			'[data-reaction=":pending:"] [data-custom-emoji-image]',
		);

		await expect(pending).toHaveAttribute("data-custom-emoji-pending");
		await expect(pending).toHaveAttribute("data-skeleton");
		await expect(pending).toHaveAttribute("aria-label", ":pending:");

		const box = pending?.getBoundingClientRect();

		await expect(Math.round(box?.width ?? 0)).toBe(16);
		await expect(Math.round(box?.height ?? 0)).toBe(16);
		await expectNoLayoutIssues(canvasElement);

		await waitFor(() =>
			expect(brokenReactionRefresh).toHaveBeenCalledWith(
				"/expired-sadpanda.png",
			),
		);

		await expect(brokenReactionRefresh).toHaveBeenCalledTimes(1);

		const panda = canvas.getByRole("button", { name: "sadpanda 12" });

		await waitFor(() =>
			expect(
				panda.querySelector("[data-custom-emoji-image]"),
			).not.toHaveAttribute("data-custom-emoji-pending"),
		);

		await expect(panda.querySelector("img")?.getAttribute("src")).toBe(
			reactionEmojiImage("#2c2c2c"),
		);

		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-reaction=":blobcat:"] [data-custom-emoji-image]',
				),
			).not.toHaveAttribute("data-skeleton"),
		);

		const count = panda.querySelectorAll(":scope > [aria-hidden]")[1];

		const emojiBox = panda
			.querySelector("[data-custom-emoji-image]")
			?.getBoundingClientRect();

		const countBox = count?.getBoundingClientRect();

		await expect((emojiBox?.right ?? 0) <= (countBox?.left ?? 0)).toBe(true);
		await expectNoLayoutIssues(canvasElement);

		document.body.dispatchEvent(
			new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }),
		);

		await userEvent.hover(panda);

		const tooltip = await screen.findByRole("tooltip", {}, { timeout: 2000 });

		await expect(tooltip).toHaveTextContent(
			"Lou, Ana, and 10 others reacted with :sadpanda:",
		);

		await userEvent.unhover(panda);
	},
};

const deletedReactionRefresh = fn();

export const CustomReactionUnavailable: Story = {
	render: () => {
		let settle: ((recovered: boolean) => void) | undefined;

		const sources: Record<string, string | undefined> = {
			":deleted:": "/deleted-emoji.png",
			":removed:": undefined,
		};

		return (
			<div class="min-h-screen bg-background p-4">
				<ReactionBar
					reactions={[
						{ emoji: ":deleted:", label: "deleted", count: 3 },
						{ emoji: ":removed:", label: "removed", count: 128, mine: true },
					]}
					onToggle={() => {}}
					renderEmoji={(emoji) => (
						<CustomEmojiImage
							src={sources[emoji]}
							name={emoji.slice(1, -1)}
							size={16}
							unavailable={emoji === ":removed:"}
							onError={(src) => {
								deletedReactionRefresh(src);

								return new Promise<boolean>((resolve) => {
									settle = resolve;
								});
							}}
						/>
					)}
				/>
				<button type="button" onClick={() => settle?.(false)}>
					Finish refetch
				</button>
			</div>
		);
	},
	parameters: iphone,
	play: async ({ canvasElement }) => {
		deletedReactionRefresh.mockClear();

		const canvas = within(canvasElement);

		const glyph = (emoji: string) => {
			return canvasElement.querySelector<HTMLElement>(
				`[data-reaction="${emoji}"] [data-custom-emoji-image]`,
			);
		};

		const removed = glyph(":removed:");

		await expect(removed).toHaveAttribute("data-custom-emoji-unavailable");
		await expect(removed).not.toHaveAttribute("data-skeleton");
		await expect(removed).toHaveAttribute("aria-label", ":removed:");

		await waitFor(() =>
			expect(deletedReactionRefresh).toHaveBeenCalledWith("/deleted-emoji.png"),
		);

		await expect(glyph(":deleted:")).toHaveAttribute("data-skeleton");

		await expect(glyph(":deleted:")).not.toHaveAttribute(
			"data-custom-emoji-unavailable",
		);

		await userEvent.click(
			canvas.getByRole("button", { name: "Finish refetch" }),
		);

		await waitFor(() =>
			expect(glyph(":deleted:")).toHaveAttribute(
				"data-custom-emoji-unavailable",
			),
		);

		await expect(glyph(":deleted:")).not.toHaveAttribute("data-skeleton");
		await expect(glyph(":deleted:")?.querySelector("img")).toBeNull();
		await expect(deletedReactionRefresh).toHaveBeenCalledTimes(1);

		for (const emoji of [":deleted:", ":removed:"]) {
			const box = glyph(emoji)?.getBoundingClientRect();

			await expect(Math.round(box?.width ?? 0)).toBe(16);
			await expect(Math.round(box?.height ?? 0)).toBe(16);

			await expect(
				getComputedStyle(glyph(emoji) as HTMLElement).animationName,
			).toBe("none");
		}

		await expect(canvasElement.textContent).not.toContain(":deleted:");
		await expect(canvasElement.textContent).not.toContain(":removed:");
		await expectNoLayoutIssues(canvasElement);
	},
};

const toolbarReply = fn();
const toolbarEdit = fn();
const toolbarForward = fn();
const toolbarAddReaction = fn();
const menuDelete = fn();
const menuReply = fn();
const toolbarThread = fn();
const toolbarCopy = fn();
const toolbarDelete = fn();
const toolbarSelect = fn();
const toolbarHide = fn();

const StandInMessage = (props: { own: boolean; text: string }) => {
	const [menuOpen, setMenuOpen] = createSignal(false);
	const [pickerOpen, setPickerOpen] = createSignal(false);

	const menu = () => {
		return (
			<MessageMenuItems
				onEdit={props.own ? fn() : undefined}
				onReply={menuReply}
				onForward={fn()}
				onOpenThread={fn()}
				onSelect={fn()}
				onCopyText={fn()}
				onViewReactions={fn()}
				developerMode
				onCopyAtUri={fn()}
				onShowInExplorer={fn()}
				onDelete={props.own ? menuDelete : undefined}
				onHide={props.own ? undefined : fn()}
			/>
		);
	};

	return (
		<MessageContextMenu
			onEdit={props.own ? fn() : undefined}
			onReply={menuReply}
			onForward={fn()}
			onOpenThread={fn()}
			onSelect={fn()}
			onCopyText={fn()}
			onViewReactions={fn()}
			developerMode
			onCopyAtUri={fn()}
			onShowInExplorer={fn()}
			onDelete={props.own ? menuDelete : undefined}
			onHide={props.own ? undefined : fn()}
		>
			<div
				data-testid={props.own ? "own-message" : "other-message"}
				class="group relative rounded-control px-4 py-6 hover:bg-card"
			>
				<StandInRow text={props.text} />
				<div
					class={
						menuOpen() || pickerOpen()
							? "absolute top-0 right-4 -translate-y-1/2"
							: "absolute top-0 right-4 -translate-y-1/2 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100"
					}
				>
					<MessageToolbar
						own={props.own}
						recentReactions={["🐦", "👀", "🔥"]}
						onReact={fn()}
						onAddReaction={() => {
							toolbarAddReaction();
							setPickerOpen((open) => !open);
						}}
						onEdit={toolbarEdit}
						onReply={toolbarReply}
						onForward={toolbarForward}
						onOpenThread={toolbarThread}
						onCopyText={toolbarCopy}
						onDelete={props.own ? toolbarDelete : undefined}
						onSelect={props.own ? undefined : toolbarSelect}
						onHide={props.own ? undefined : toolbarHide}
						menu={menu()}
						menuOpen={menuOpen()}
						onMenuOpenChange={setMenuOpen}
					/>
					<Show when={pickerOpen()}>
						<div
							role="dialog"
							aria-label="Emoji picker"
							class="absolute top-full right-0 mt-1.5 grid w-56 grid-cols-6 gap-1 rounded-control-lg border border-border bg-popover p-2 shadow-overlay"
						>
							<For
								each={[
									"😀",
									"😂",
									"😍",
									"🥲",
									"🤔",
									"😴",
									"👍",
									"🙏",
									"🎉",
									"🔥",
									"🐦",
									"👀",
								]}
							>
								{(emoji) => (
									<button
										type="button"
										aria-label={`React with ${emoji}`}
										onClick={() => setPickerOpen(false)}
										class="flex size-8 items-center justify-center rounded-control-sm text-lg hover:bg-popover-highlight"
									>
										{emoji}
									</button>
								)}
							</For>
						</div>
					</Show>
				</div>
			</div>
		</MessageContextMenu>
	);
};

export const Toolbar: Story = {
	render: () => (
		<div class="flex min-h-screen flex-col gap-10 bg-background p-8 pt-16">
			<StandInMessage own text="Your message: react, edit, forward, more." />
			<StandInMessage
				own={false}
				text="Someone else's message: react, reply, forward, more."
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		toolbarReply.mockClear();
		toolbarEdit.mockClear();
		menuDelete.mockClear();

		const canvas = within(canvasElement);

		const [ownBar, otherBar] = canvas
			.getAllByRole("toolbar", { name: "Message actions" })
			.map((element) => within(element));

		const names = (bar: typeof ownBar) => {
			return bar
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label"));
		};

		await expect(names(ownBar)).toEqual([
			"React with 🐦",
			"React with 👀",
			"React with 🔥",
			"Add reaction",
			"Edit",
			"Forward",
			"More actions",
		]);

		await expect(names(otherBar)).toEqual([
			"React with 🐦",
			"React with 👀",
			"React with 🔥",
			"Add reaction",
			"Reply",
			"Forward",
			"More actions",
		]);

		const separators = canvasElement.querySelectorAll(
			"[data-toolbar-separator]",
		);

		await expect(separators.length).toBe(2);

		const ownButtons = canvas
			.getAllByRole("toolbar", { name: "Message actions" })[0]
			.querySelectorAll<HTMLElement>(
				"[data-toolbar-action], button[aria-label='More actions']",
			);

		const flush = (left: HTMLElement, right: HTMLElement) => {
			return Math.abs(
				right.getBoundingClientRect().left - left.getBoundingClientRect().right,
			);
		};

		await expect(flush(ownButtons[0], ownButtons[1])).toBeLessThan(0.5);
		await expect(flush(ownButtons[3], ownButtons[4])).toBeLessThan(0.5);
		await expect(flush(ownButtons[4], ownButtons[5])).toBeLessThan(0.5);

		const toolbarElement = canvasElement.querySelector(
			"[data-message-toolbar]",
		) as HTMLElement;

		const toolbarStyle = getComputedStyle(toolbarElement);

		await expect(toolbarStyle.paddingTop).toBe("2px");
		await expect(toolbarStyle.borderTopLeftRadius).toBe("10px");

		await expect(
			getComputedStyle(
				toolbarElement.querySelector("[data-toolbar-action]") as HTMLElement,
			).borderTopLeftRadius,
		).toBe("8px");

		await expect(
			canvasElement.querySelectorAll(
				"[data-message-toolbar] [data-animated-icon], [data-message-toolbar] .icon-fx",
			).length,
		).toBe(0);

		await userEvent.click(otherBar.getByRole("button", { name: "Reply" }));
		await expect(toolbarReply).toHaveBeenCalledTimes(1);
		await userEvent.click(ownBar.getByRole("button", { name: "Edit" }));
		await expect(toolbarEdit).toHaveBeenCalledTimes(1);

		await userEvent.click(ownBar.getByRole("button", { name: "More actions" }));

		const menu = await screen.findByRole("menu");

		await waitFor(() =>
			expect(
				within(menu).getByRole("menuitem", { name: "Delete message" }),
			).toBeVisible(),
		);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Delete message" }),
		);

		await expect(menuDelete).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

export const ToolbarShiftReveal: Story = {
	render: () => (
		<div class="flex min-h-screen flex-col gap-10 bg-background p-8 pt-16">
			<StandInMessage own text="Hold Shift for reply, thread, copy, delete." />
			<StandInMessage
				own={false}
				text="Hold Shift for thread, copy, select, hide."
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		toolbarThread.mockClear();
		toolbarDelete.mockClear();
		toolbarHide.mockClear();

		const canvas = within(canvasElement);

		const [ownElement, otherElement] = canvas.getAllByRole("toolbar", {
			name: "Message actions",
		});

		const ownBar = within(ownElement);
		const otherBar = within(otherElement);

		const names = (bar: typeof ownBar) => {
			return bar
				.getAllByRole("button")
				.map((button) => button.getAttribute("aria-label"));
		};

		const xOf = (bar: typeof ownBar, name: string) => {
			return Math.round(
				bar.getByRole("button", { name }).getBoundingClientRect().left,
			);
		};

		const regular = (bar: typeof ownBar, own: boolean) => {
			return ["Add reaction", own ? "Edit" : "Reply", "Forward"].map((name) =>
				xOf(bar, name),
			);
		};

		const ownBefore = regular(ownBar, true);
		const otherBefore = regular(otherBar, false);

		const rightOf = (element: HTMLElement) => {
			return Math.round(element.getBoundingClientRect().right);
		};

		const ownRight = rightOf(ownElement);

		const moreRect = ownBar
			.getByRole("button", { name: "More actions" })
			.getBoundingClientRect();

		const otherMoreRect = otherBar
			.getByRole("button", { name: "More actions" })
			.getBoundingClientRect();

		await expect(
			canvasElement.querySelectorAll("[data-toolbar-extras]"),
		).toHaveLength(0);

		await expect(names(ownBar)).not.toContain("Delete message");

		window.dispatchEvent(
			new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }),
		);

		await waitFor(() =>
			expect(names(ownBar)).toEqual([
				"Reply",
				"Open thread",
				"Copy text",
				"Add reaction",
				"Edit",
				"Forward",
				"Delete message",
			]),
		);

		await expect(names(otherBar)).toEqual([
			"Open thread",
			"Copy text",
			"Move messages",
			"Add reaction",
			"Reply",
			"Forward",
			"Hide message",
		]);

		const hideRect = otherBar
			.getByRole("button", { name: "Hide message" })
			.getBoundingClientRect();

		await expect(Math.round(hideRect.left)).toBe(
			Math.round(otherMoreRect.left),
		);

		await expect(Math.round(hideRect.width)).toBe(
			Math.round(otherMoreRect.width),
		);

		await expect(
			otherBar.getByRole("button", { name: "Hide message" }).className,
		).toContain("text-destructive");

		await expect(
			canvasElement.querySelectorAll("[data-toolbar-separator]"),
		).toHaveLength(0);

		await expect(regular(ownBar, true)).toEqual(ownBefore);
		await expect(regular(otherBar, false)).toEqual(otherBefore);
		await expect(rightOf(ownElement)).toBe(ownRight);

		const extras = ownElement.querySelector<HTMLElement>(
			"[data-toolbar-extras]",
		);

		await expect(
			(extras as HTMLElement).getBoundingClientRect().right,
		).toBeLessThanOrEqual(
			ownBar
				.getByRole("button", { name: "Add reaction" })
				.getBoundingClientRect().left + 0.5,
		);

		const deleteButton = ownBar.getByRole("button", { name: "Delete message" });

		await expect(deleteButton.className).toContain("text-destructive");

		const deleteRect = deleteButton.getBoundingClientRect();

		await expect(Math.round(deleteRect.left)).toBe(Math.round(moreRect.left));
		await expect(Math.round(deleteRect.width)).toBe(Math.round(moreRect.width));

		await expect(Math.round(deleteRect.height)).toBe(
			Math.round(moreRect.height),
		);

		await expect(deleteButton.textContent?.trim()).toBe("");
		await expect(deleteButton.querySelector("svg")).not.toBeNull();

		const probe = document.createElement("span");

		probe.className = "text-destructive";
		document.body.append(probe);

		const danger = getComputedStyle(probe).color;

		probe.remove();
		await expect(getComputedStyle(deleteButton).color).toBe(danger);

		const restingBackground = getComputedStyle(deleteButton).backgroundColor;

		deleteButton.setAttribute("data-expanded", "");
		await expect(getComputedStyle(deleteButton).color).toBe(danger);

		await expect(getComputedStyle(deleteButton).backgroundColor).not.toBe(
			restingBackground,
		);

		deleteButton.removeAttribute("data-expanded");

		const composer = document.createElement("textarea");

		document.body.append(composer);
		composer.focus();

		composer.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Shift",
				shiftKey: true,
				bubbles: true,
			}),
		);

		await waitFor(() => expect(names(ownBar)).toContain("More actions"));
		composer.remove();

		window.dispatchEvent(
			new PointerEvent("pointermove", { clientX: 3, clientY: 5 }),
		);

		window.dispatchEvent(
			new PointerEvent("pointermove", { clientX: 4, clientY: 6 }),
		);

		await waitFor(() => expect(names(ownBar)).toContain("Delete message"));

		await userEvent.click(
			ownBar.getByRole("button", { name: "Delete message" }),
		);

		await expect(toolbarDelete).toHaveBeenCalledTimes(1);

		await userEvent.click(
			otherBar.getByRole("button", { name: "Open thread" }),
		);

		await expect(toolbarThread).toHaveBeenCalledTimes(1);

		await userEvent.click(
			otherBar.getByRole("button", { name: "Hide message" }),
		);

		await expect(toolbarHide).toHaveBeenCalledTimes(1);

		window.dispatchEvent(
			new KeyboardEvent("keyup", { key: "Shift", shiftKey: false }),
		);

		await waitFor(() => expect(names(ownBar)).toContain("More actions"));

		await expect(names(ownBar)).toEqual([
			"React with 🐦",
			"React with 👀",
			"React with 🔥",
			"Add reaction",
			"Edit",
			"Forward",
			"More actions",
		]);

		await expect(
			canvasElement.querySelectorAll("[data-toolbar-separator]"),
		).toHaveLength(2);

		await expect(regular(ownBar, true)).toEqual(ownBefore);
		await expect(regular(otherBar, false)).toEqual(otherBefore);
	},
};

export const RightClickMenu: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8 pt-16">
			<StandInMessage
				own={false}
				text="Right-click this message for the full menu."
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		menuReply.mockClear();

		const row = within(canvasElement).getByTestId("other-message");
		const rect = row.getBoundingClientRect();

		row.dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
				button: 2,
				clientX: rect.left + 40,
				clientY: rect.top + 20,
			}),
		);

		const menu = await screen.findByRole("menu");

		await within(menu).findByRole("menuitem", { name: "Hide message" });

		const items = within(menu)
			.getAllByRole("menuitem")
			.map((item) => item.textContent?.trim());

		await expect(items).toEqual([
			"Reply",
			"Forward",
			"Open thread",
			"Move messages",
			"Copy text",
			"View reactions",
			"Developer mode",
			"Hide message",
		]);

		await userEvent.keyboard("{ArrowDown}");

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Reply" }),
		);

		await expect(menuReply).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

const swipeReply = fn();

const nextFrame = () => {
	return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
};

export const SwipeReply: Story = {
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div class="min-h-screen bg-background py-4">
				<SwipeToReply onReply={swipeReply}>
					<StandInRow text="Swipe this message to the left to reply." />
				</SwipeToReply>
			</div>
		</HapticsProvider>
	),
	parameters: iphone,
	play: async ({ canvasElement }) => {
		swipeReply.mockClear();
		haptics.impact.mockClear();

		const content = canvasElement.querySelector(
			"[data-swipe-content]",
		) as HTMLElement;

		const rect = content.getBoundingClientRect();
		const y = rect.top + rect.height / 2;
		const startX = rect.left + 300;

		touch("pointerdown", content, startX, y);
		touch("pointermove", content, startX - 12, y);
		touch("pointermove", content, startX - 20, y);
		await nextFrame();
		await nextFrame();
		touch("pointerup", content, startX - 20, y);
		await nextFrame();
		await expect(swipeReply).not.toHaveBeenCalled();
		await expect(haptics.impact).not.toHaveBeenCalled();

		touch("pointerdown", content, startX, y);
		touch("pointermove", content, startX - 12, y);
		await nextFrame();
		touch("pointermove", content, startX - 40, y);
		await nextFrame();
		touch("pointermove", content, startX - 70, y);
		await nextFrame();
		await waitFor(() => expect(haptics.impact).toHaveBeenCalledTimes(1));

		await expect(
			canvasElement.querySelector("[data-swipe-arrow]"),
		).toHaveAttribute("data-crossed");

		await expect(getComputedStyle(content).borderTopRightRadius).toBe("0px");
		await expect(getComputedStyle(content).borderBottomRightRadius).toBe("0px");
		touch("pointermove", content, startX - 80, y);
		await nextFrame();
		await expect(haptics.impact).toHaveBeenCalledTimes(1);
		touch("pointerup", content, startX - 80, y);
		await expect(swipeReply).toHaveBeenCalledTimes(1);

		for (let frame = 0; frame < 60; frame++) {
			await nextFrame();

			const match = /translateX\((-?[\d.]+)px\)/.exec(content.style.transform);
			const translate = match ? Number(match[1]) : 0;

			await expect(translate).toBeLessThanOrEqual(0);

			const reveal = canvasElement.querySelector<HTMLElement>(
				"[data-swipe-reveal]",
			);

			if (!reveal) break;

			const exposed = Number(reveal.dataset.exposed);

			await expect(exposed).toBe(Math.max(0, -translate));

			if (exposed === 0) await expect(reveal.style.visibility).toBe("hidden");
		}

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-swipe-reveal]")).toBeNull(),
		);
	},
};

const ARROW_DRAGS = [64, 72, 80, 88];

export const SwipeReplyArrowCentered: Story = {
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div class="min-h-screen bg-background py-4">
				<SwipeToReply onReply={fn()}>
					<StandInRow text="The arrow stays centered in the reveal." />
				</SwipeToReply>
			</div>
		</HapticsProvider>
	),
	parameters: iphone,
	play: async ({ canvasElement }) => {
		const content = canvasElement.querySelector(
			"[data-swipe-content]",
		) as HTMLElement;

		const rect = content.getBoundingClientRect();
		const y = rect.top + rect.height / 2;
		const startX = rect.left + 300;

		touch("pointerdown", content, startX, y);
		touch("pointermove", content, startX - 12, y);
		await nextFrame();

		for (const drag of ARROW_DRAGS) {
			touch("pointermove", content, startX - drag, y);
			await nextFrame();

			const reveal = await waitFor(() => {
				const element = canvasElement.querySelector<HTMLElement>(
					"[data-swipe-reveal]",
				);

				expect(element).not.toBeNull();

				return element as HTMLElement;
			});

			const exposed = Number(reveal.dataset.exposed);
			const arrow = reveal.querySelector("[data-swipe-arrow] svg");

			if (!arrow) throw new Error("Missing swipe arrow");

			const revealRect = reveal.getBoundingClientRect();
			const surfaceRect = content.getBoundingClientRect();
			const arrowRect = arrow.getBoundingClientRect();
			const visibleCenterX = (surfaceRect.right + revealRect.right) / 2;
			const visibleCenterY = revealRect.top + revealRect.height / 2;

			await expect(exposed).toBeGreaterThanOrEqual(REPLY_SWIPE_THRESHOLD);

			await expect(revealRect.right - surfaceRect.right).toBeCloseTo(
				exposed,
				0,
			);

			await expect(arrowRect.width).toBeGreaterThan(0);

			await expect(
				Math.abs(arrowRect.left + arrowRect.width / 2 - visibleCenterX),
			).toBeLessThanOrEqual(1);

			await expect(
				Math.abs(arrowRect.top + arrowRect.height / 2 - visibleCenterY),
			).toBeLessThanOrEqual(1);
		}

		touch("pointercancel", content, startX - 88, y);

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-swipe-reveal]")).toBeNull(),
		);
	},
};

const sliderReply = fn();

const refusedReply = fn();
const refusedParentMove = fn();

export const SwipeReplyRefused: Story = {
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div
				class="min-h-screen bg-background py-4"
				onPointerMove={refusedParentMove}
			>
				<SwipeToReply canSwipe={() => false} onReply={refusedReply}>
					<StandInRow text="This message stays put when you swipe it." />
				</SwipeToReply>
			</div>
		</HapticsProvider>
	),
	parameters: iphone,
	play: async ({ canvasElement }) => {
		refusedReply.mockClear();

		const content = canvasElement.querySelector(
			"[data-swipe-content]",
		) as HTMLElement;

		const rect = content.getBoundingClientRect();
		const y = rect.top + rect.height / 2;
		const startX = rect.left + 300;

		touch("pointerdown", content, startX, y);
		refusedParentMove.mockClear();
		touch("pointermove", content, startX - 12, y);
		touch("pointermove", content, startX - 80, y);
		await nextFrame();
		await nextFrame();
		await expect(refusedParentMove).toHaveBeenCalledTimes(2);
		await expect(content.style.transform).toBe("");
		touch("pointerup", content, startX - 80, y);
		await expect(refusedReply).not.toHaveBeenCalled();
	},
};

export const SwipeReplyIgnoresSlider: Story = {
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div class="min-h-screen bg-background py-4">
				<SwipeToReply onReply={sliderReply}>
					<StandInRow text="Dragging the seek bar scrubs the video." />
					<div
						role="slider"
						aria-label="Seek"
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={0}
						tabIndex={0}
						data-testid="slider"
						class="mx-3 h-6 bg-secondary"
					/>
				</SwipeToReply>
			</div>
		</HapticsProvider>
	),
	parameters: iphone,
	play: async ({ canvasElement }) => {
		const slider = canvasElement.querySelector(
			"[data-testid='slider']",
		) as HTMLElement;

		const content = canvasElement.querySelector(
			"[data-swipe-content]",
		) as HTMLElement;

		const sliderRect = slider.getBoundingClientRect();
		const sliderY = sliderRect.top + sliderRect.height / 2;
		const sliderX = sliderRect.left + 300;

		touch("pointerdown", slider, sliderX, sliderY);

		for (const drag of [12, 40, 80]) {
			touch("pointermove", slider, sliderX - drag, sliderY);
			await nextFrame();
		}

		touch("pointerup", slider, sliderX - 80, sliderY);
		await nextFrame();

		await expect(canvasElement.querySelector("[data-swipe-reveal]")).toBeNull();
		await expect(content.style.transform).toBe("");
		await expect(sliderReply).not.toHaveBeenCalled();

		const rowRect = content.getBoundingClientRect();
		const rowY = rowRect.top + 12;
		const rowX = rowRect.left + 300;

		touch("pointerdown", content, rowX, rowY);
		touch("pointermove", content, rowX - 12, rowY);
		await nextFrame();
		touch("pointermove", content, rowX - 80, rowY);
		await nextFrame();

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-swipe-reveal]")).not.toBeNull(),
		);

		touch("pointercancel", content, rowX - 80, rowY);
	},
};

const BAND_NOW = new Date("2026-11-15T12:00:00Z");

const bandRows = [
	{ id: "start", continuation: false, text: "First message in a group." },
	{ id: "follow", continuation: true, text: "A follow-up in the same group." },
];

export const SwipeReplyBand: Story = {
	render: () => (
		<HapticsProvider haptics={haptics}>
			<div
				class="min-h-screen bg-background py-4"
				style={chatLayoutVars("mobile")}
			>
				<For each={bandRows}>
					{(row) => (
						<SwipeToReply onReply={fn()}>
							<MessageGestures longPress={false}>
								<MessageRow
									data-testid={`band-${row.id}`}
									author={{ name: "Lou" }}
									timestamp={BAND_NOW}
									now={BAND_NOW}
									locale="en-GB"
									platform="mobile"
									continuation={row.continuation}
								>
									{row.text}
								</MessageRow>
							</MessageGestures>
						</SwipeToReply>
					)}
				</For>
			</div>
		</HapticsProvider>
	),
	parameters: iphone,
	play: async ({ canvasElement }) => {
		for (const { id } of bandRows) {
			const row = within(canvasElement).getByTestId(`band-${id}`);
			const wrapper = row.closest("[data-swipe-to-reply]") as HTMLElement;

			const content = wrapper.querySelector(
				"[data-swipe-content]",
			) as HTMLElement;

			const rect = row.getBoundingClientRect();
			const y = rect.top + rect.height / 2;
			const startX = rect.left + 300;

			touch("pointerdown", content, startX, y);
			touch("pointermove", content, startX - 12, y);
			await nextFrame();
			touch("pointermove", content, startX - 40, y);
			await nextFrame();

			const reveal = await waitFor(() => {
				const element = wrapper.querySelector<HTMLElement>(
					"[data-swipe-reveal]",
				);

				expect(element).not.toBeNull();

				return element as HTMLElement;
			});

			const revealRect = reveal.getBoundingClientRect();
			const surfaceRect = content.getBoundingClientRect();
			const rowRect = row.getBoundingClientRect();

			await expect(revealRect.top).toBeCloseTo(rowRect.top, 0);
			await expect(revealRect.bottom).toBeCloseTo(rowRect.bottom, 0);
			await expect(surfaceRect.top).toBeCloseTo(rowRect.top, 0);
			await expect(surfaceRect.bottom).toBeCloseTo(rowRect.bottom, 0);

			touch("pointercancel", content, startX - 40, y);

			await waitFor(() =>
				expect(wrapper.querySelector("[data-swipe-reveal]")).toBeNull(),
			);
		}

		const start = within(canvasElement).getByTestId("band-start");
		const startWrapper = start.closest("[data-swipe-to-reply]") as HTMLElement;

		await expect(
			start.getBoundingClientRect().top -
				startWrapper.getBoundingClientRect().top,
		).toBeGreaterThan(0);
	},
};

const drawerReply = fn();
const drawerReact = fn();

export const LongPressDrawer: Story = {
	render: () => {
		const [open, setOpen] = createSignal(false);
		const [pressed, setPressed] = createSignal(false);

		return (
			<HapticsProvider haptics={haptics}>
				<div class="min-h-screen bg-background py-4">
					<MessageGestures
						onLongPress={() => {
							setPressed(true);
							setOpen(true);
						}}
					>
						<div
							data-testid="pressable-row"
							class={pressed() ? "bg-muted/60" : undefined}
						>
							<StandInRow text="Long-press this message for actions." />
						</div>
					</MessageGestures>
					<MessageActionsDrawer
						open={open()}
						onOpenChange={(next) => {
							setOpen(next);

							if (!next) setPressed(false);
						}}
						quickReactions={["👍", "❤️", "😂", "🐦"]}
						onReact={drawerReact}
						onMoreReactions={fn()}
						onEdit={fn()}
						onReply={drawerReply}
						onForward={fn()}
						onOpenThread={fn()}
						onSelect={fn()}
						onCopyText={fn()}
						onHide={fn()}
						onDelete={fn()}
						developer={{
							atUri:
								"at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/social.colibri.beta.message/3lmsg",
							explorerHref:
								"https://pds.ls/at://did:plc:ewvi7nxzyoun6zhxrhs64oiz/social.colibri.beta.message/3lmsg",
						}}
					/>
				</div>
			</HapticsProvider>
		);
	},
	parameters: iphone,
	play: async ({ canvasElement }) => {
		drawerReply.mockClear();
		haptics.impact.mockClear();

		const row = within(canvasElement).getByTestId("pressable-row");
		const rect = row.getBoundingClientRect();

		touch("pointerdown", row, rect.left + 40, rect.top + 20);

		const host = row.closest("[data-message-gestures]") as HTMLElement;

		await waitFor(() =>
			expect(host.querySelector("[data-ripple-wave]")).not.toBeNull(),
		);

		await new Promise((resolve) => setTimeout(resolve, 500));
		await expect(haptics.impact).toHaveBeenCalledWith("medium");

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		touch("pointerup", row, rect.left + 40, rect.top + 20);
		touch("pointerup", document.body, 4, 4);

		document.body.dispatchEvent(
			new MouseEvent("click", {
				bubbles: true,
				cancelable: true,
				clientX: 4,
				clientY: 4,
			}),
		);

		await new Promise((resolve) => setTimeout(resolve, 400));
		await expect(row).toHaveClass("bg-muted/60");

		await expect(screen.getByRole("dialog", { name: "Message actions" })).toBe(
			dialog,
		);

		await waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "Reply" }),
			).toBeVisible(),
		);

		await expect(
			within(dialog).getByRole("button", { name: "React with 🐦" }),
		).toBeVisible();

		const developer = within(dialog).getByRole("region", {
			name: "Developer mode",
		});

		await expect(
			within(developer).getByRole("button", { name: "Copy AT-URI" }),
		).toBeVisible();

		await expect(
			within(developer).getByRole("link", { name: "Show on PDSls" }),
		).toHaveAttribute("href", expect.stringContaining("pds.ls"));

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Reply" }),
		);

		await expect(drawerReply).toHaveBeenCalledTimes(1);

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Message actions" }),
			).toBeNull(),
		);
	},
};

const doubleTapReact = fn();
const doubleTapRaw = fn();
const doubleTapReply = fn();

const DoubleTapDemo = () => {
	const [reactions, setReactions] = createSignal<Reaction[]>([
		{ emoji: "👀", count: 2, reactors: ["Lou", "Kris"] },
	]);

	const [replyingTo, setReplyingTo] = createSignal<string>();

	const react = (emoji: string) => {
		doubleTapReact(emoji);

		setReactions((current) => {
			const existing = current.find((reaction) => reaction.emoji === emoji);

			if (existing?.mine) return current;

			if (existing) {
				return current.map((reaction) =>
					reaction.emoji === emoji
						? { ...reaction, count: reaction.count + 1, mine: true }
						: reaction,
				);
			}

			return [...current, { emoji, count: 1, mine: true }];
		});
	};

	const toggle = (emoji: string, mine: boolean) => {
		return setReactions((current) =>
			current
				.map((reaction) =>
					reaction.emoji === emoji
						? {
								...reaction,
								mine: !mine,
								count: reaction.count + (mine ? -1 : 1),
							}
						: reaction,
				)
				.filter((reaction) => reaction.count > 0),
		);
	};

	return (
		<div class="flex min-h-screen flex-col gap-6 bg-background py-4">
			<MessageGestures
				doubleTap
				doubleTapAction="react"
				doubleTapEmoji="🐦"
				onReact={react}
				onDoubleTap={doubleTapRaw}
			>
				<div data-testid="tap-row">
					<StandInRow text="Double-tap to react with 🐦." />
				</div>
				<div class="pl-[68px]">
					<ReactionBar reactions={reactions()} onToggle={toggle} />
				</div>
			</MessageGestures>
			<MessageGestures
				doubleTap
				doubleTapAction="editOrReply"
				canEdit={false}
				onReply={() => {
					doubleTapReply();
					setReplyingTo("Lou");
				}}
			>
				<div data-testid="reply-row">
					<StandInRow text="Double-tap someone else's message to reply." />
				</div>
			</MessageGestures>
			<Show when={replyingTo()}>
				{(name) => (
					<div
						data-testid="reply-state"
						class="mx-4 rounded-control bg-info/10 px-3 py-2 text-sm text-foreground"
					>
						Replying to {name()}
					</div>
				)}
			</Show>
		</div>
	);
};

export const DoubleTap: Story = {
	render: () => <DoubleTapDemo />,
	parameters: iphone,
	play: async ({ canvasElement }) => {
		doubleTapReact.mockClear();
		doubleTapRaw.mockClear();

		const row = within(canvasElement).getByTestId("tap-row");
		const rect = row.getBoundingClientRect();
		const x = rect.left + 40;
		const y = rect.top + 20;

		touch("pointerdown", row, x, y);
		touch("pointerup", row, x, y);
		await expect(doubleTapRaw).not.toHaveBeenCalled();
		touch("pointerdown", row, x, y);
		touch("pointerup", row, x, y);
		await expect(doubleTapRaw).toHaveBeenCalledTimes(1);
		await expect(doubleTapReact).toHaveBeenCalledWith("🐦");

		const birdChip = await waitFor(() => {
			const chip = canvasElement.querySelector<HTMLElement>(
				'[data-reaction="🐦"]',
			);

			if (!chip) throw new Error("No 🐦 reaction chip yet");

			return chip;
		});

		await expect(birdChip).toHaveAttribute("aria-pressed", "true");
		await expect(birdChip).toHaveAccessibleName("🐦 1");

		const replyRow = within(canvasElement).getByTestId("reply-row");
		const replyRect = replyRow.getBoundingClientRect();
		const rx = replyRect.left + 40;
		const ry = replyRect.top + 20;

		doubleTapReply.mockClear();
		touch("pointerdown", replyRow, rx, ry);
		touch("pointerup", replyRow, rx, ry);
		touch("pointerdown", replyRow, rx, ry);
		touch("pointerup", replyRow, rx, ry);
		await expect(doubleTapReply).toHaveBeenCalledTimes(1);

		await expect(
			await within(canvasElement).findByTestId("reply-state"),
		).toHaveTextContent("Replying to Lou");

		const surface = canvasElement.querySelector(
			"[data-message-gestures]",
		) as HTMLElement;

		await expect(surface.style.touchAction).toBe("manipulation");
		await expect(surface.style.userSelect).toBe("none");

		doubleTapRaw.mockClear();

		const wait = (ms: number) => {
			return new Promise((resolve) => setTimeout(resolve, ms));
		};

		const realTap = async (pressMs: number) => {
			touch("pointerdown", row, x, y);

			row.dispatchEvent(
				new TouchEvent("touchstart", { bubbles: true, cancelable: true }),
			);

			await wait(pressMs);
			touch("pointerup", row, x + 2, y + 1);

			row.dispatchEvent(
				new TouchEvent("touchend", { bubbles: true, cancelable: true }),
			);

			row.dispatchEvent(
				new MouseEvent("click", {
					bubbles: true,
					cancelable: true,
					clientX: x + 2,
					clientY: y + 1,
				}),
			);
		};

		await realTap(110);
		await wait(190);
		await realTap(120);
		await expect(doubleTapRaw).toHaveBeenCalledTimes(1);

		doubleTapRaw.mockClear();
		await realTap(90);
		await wait(420);
		await realTap(90);
		await expect(doubleTapRaw).not.toHaveBeenCalled();
	},
};

type Listener = (event: unknown) => void;

const fakeElement = () => {
	const handlers = new Map<string, Set<Listener>>();

	const element = {
		clientWidth: 400,
		addEventListener: (type: string, handler: Listener) => {
			const set = handlers.get(type) ?? new Set<Listener>();

			set.add(handler);
			handlers.set(type, set);
		},
		removeEventListener: (type: string, handler: Listener) => {
			handlers.get(type)?.delete(handler);
		},
	};

	const dispatch = (type: string, event: Record<string, unknown>) => {
		for (const handler of [...(handlers.get(type) ?? [])]) handler(event);
	};

	return { element: element as unknown as HTMLElement, dispatch, handlers };
};

const fakePointer = (x: number, extra: Record<string, unknown> = {}) => {
	return {
		clientX: x,
		clientY: 0,
		pointerType: "touch",
		stopPropagation: () => {},
		...extra,
	};
};

const withFrames = async (
	run: (frames: {
		flush: () => void;
		cancel: ReturnType<typeof fn>;
		pending: () => number;
	}) => void | Promise<void>,
) => {
	const queued = new Map<number, FrameRequestCallback>();
	let nextId = 1;
	const originalRequest = window.requestAnimationFrame;
	const originalCancel = window.cancelAnimationFrame;

	const cancel = fn((id: number) => {
		queued.delete(id);
	});

	window.requestAnimationFrame = (callback) => {
		const id = nextId++;

		queued.set(id, callback);

		return id;
	};

	window.cancelAnimationFrame = cancel;

	const flush = () => {
		const pending = [...queued.values()];

		queued.clear();

		for (const callback of pending) callback(0);
	};

	try {
		await run({ flush, cancel, pending: () => queued.size });
	} finally {
		window.requestAnimationFrame = originalRequest;
		window.cancelAnimationFrame = originalCancel;
	}
};

export const SwipeUtility: Story = {
	render: () => (
		<p class="p-4 text-sm text-muted-foreground">
			Runs the ported swipe recognizer checks in the play function.
		</p>
	),
	play: async () => {
		await withFrames(({ flush, pending }) => {
			const { element, dispatch } = fakeElement();
			const onSwipeMove = fn();

			createRoot((dispose) => {
				createSwipe(element, { onSwipeRight: () => {}, onSwipeMove });
				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(30));
				dispatch("pointermove", fakePointer(50));
				dispatch("pointermove", fakePointer(80));
				expect(onSwipeMove).not.toHaveBeenCalled();
				expect(pending()).toBe(1);
				flush();
				expect(onSwipeMove).toHaveBeenCalledTimes(1);
				expect(onSwipeMove).toHaveBeenCalledWith(80);
				dispose();
			});
		});

		await withFrames(({ flush }) => {
			const { element, dispatch } = fakeElement();
			const onSwipeMove = fn();

			createRoot((dispose) => {
				createSwipe(element, { onSwipeRight: () => {}, onSwipeMove });
				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(30));
				flush();
				dispatch("pointermove", fakePointer(60));
				flush();
				expect(onSwipeMove.mock.calls).toEqual([[30], [60]]);
				dispose();
			});
		});

		await withFrames(({ flush }) => {
			const { element, dispatch } = fakeElement();
			const onSwipeMove = fn();
			const onSwipeRight = fn();

			createRoot((dispose) => {
				createSwipe(element, { onSwipeRight, onSwipeMove, commitRatio: 0.45 });
				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(300));
				dispatch("pointerup", fakePointer(300));
				expect(onSwipeRight).toHaveBeenCalledTimes(1);
				expect(onSwipeMove).toHaveBeenCalledTimes(1);
				expect(onSwipeMove).toHaveBeenCalledWith(null);
				flush();
				expect(onSwipeMove).toHaveBeenCalledTimes(1);
				dispose();
			});
		});

		await withFrames(({ flush, cancel }) => {
			const { element, dispatch } = fakeElement();
			const onSwipeMove = fn();

			const dispose = createRoot((disposeRoot) => {
				createSwipe(element, { onSwipeRight: () => {}, onSwipeMove });
				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(30));

				return disposeRoot;
			});

			dispose();
			expect(cancel).toHaveBeenCalled();
			flush();
			expect(onSwipeMove).not.toHaveBeenCalled();
		});

		await withFrames(() => {
			const { element, dispatch, handlers } = fakeElement();

			createRoot((dispose) => {
				createSwipe(element, {
					onSwipeRight: () => {},
					onSwipeMove: () => {},
				});

				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(300));
				dispatch("pointerup", fakePointer(300));
				expect(handlers.get("click")?.size).toBe(1);

				const preventDefault = fn();
				const stopPropagation = fn();

				dispatch("click", { preventDefault, stopPropagation });
				expect(preventDefault).toHaveBeenCalledTimes(1);
				expect(stopPropagation).toHaveBeenCalledTimes(1);
				dispose();
			});
		});

		await withFrames(() => {
			const { element, dispatch, handlers } = fakeElement();

			createRoot((dispose) => {
				createSwipe(element, {
					onSwipeRight: () => {},
					onSwipeMove: () => {},
				});

				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointermove", fakePointer(300));
				dispatch("pointerup", fakePointer(300));
				expect(handlers.get("click")?.size).toBe(1);
				dispatch("pointerdown", fakePointer(0, { target: element }));
				expect(handlers.get("click")?.size).toBe(0);

				const preventDefault = fn();

				dispatch("click", { preventDefault, stopPropagation: () => {} });
				expect(preventDefault).not.toHaveBeenCalled();
				dispose();
			});
		});

		await withFrames(() => {
			const { element, dispatch, handlers } = fakeElement();

			createRoot((dispose) => {
				createSwipe(element, {
					onSwipeRight: () => {},
					onSwipeMove: () => {},
				});

				dispatch("pointerdown", fakePointer(0, { target: element }));
				dispatch("pointerup", fakePointer(0));
				expect(handlers.get("click")?.size ?? 0).toBe(0);
				dispose();
			});
		});
	},
};

const touchAt = (target: EventTarget, type: string, x: number, y: number) => {
	return target.dispatchEvent(
		new PointerEvent(type, {
			pointerId: 41,
			pointerType: "touch",
			isPrimary: true,
			clientX: x,
			clientY: y,
			bubbles: true,
		}),
	);
};

export const LongPressCancelsWhenAnotherGestureTakesOver: Story = {
	render: () => {
		const [count, setCount] = createSignal(0);

		return (
			<div class="p-4">
				<MessageGestures onLongPress={() => setCount((value) => value + 1)}>
					<div data-testid="row" class="rounded-control bg-card p-4">
						Hold me
					</div>
				</MessageGestures>
				<output data-testid="calls">{count()}</output>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByTestId("row");
		const calls = canvas.getByTestId("calls");
		const box = row.getBoundingClientRect();
		const x = box.left + 20;
		const y = box.top + 20;

		touchAt(row, "pointerdown", x, y);
		touchAt(document.body, "pointermove", x + 30, y);
		await new Promise((resolve) => setTimeout(resolve, 550));
		touchAt(document.body, "pointerup", x + 30, y);
		await expect(calls).toHaveTextContent("0");
		touchAt(row, "pointerdown", x, y);
		await new Promise((resolve) => setTimeout(resolve, 550));
		touchAt(row, "pointerup", x, y);
		await expect(calls).toHaveTextContent("1");
	},
};

const rightClick = (target: Element) => {
	const box = target.getBoundingClientRect();

	const position = {
		clientX: box.left + 10,
		clientY: box.top + 10,
	};

	target.dispatchEvent(
		new PointerEvent("pointerdown", {
			...position,
			pointerType: "mouse",
			button: 2,
			bubbles: true,
		}),
	);

	const event = new MouseEvent("contextmenu", {
		...position,
		button: 2,
		bubbles: true,
		cancelable: true,
	});

	target.dispatchEvent(event);

	return event;
};

export const RightClickOpensLongPressMenu: Story = {
	render: () => {
		const [count, setCount] = createSignal(0);

		return (
			<div class="p-4">
				<MessageGestures onLongPress={() => setCount((value) => value + 1)}>
					<div data-testid="row" class="rounded-control bg-card p-4">
						Right click me
						<button type="button" data-menu-trigger="" data-testid="ignored">
							Author
						</button>
					</div>
				</MessageGestures>
				<output data-testid="calls">{count()}</output>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const calls = canvas.getByTestId("calls");
		const event = rightClick(canvas.getByTestId("row"));

		await expect(event.defaultPrevented).toBe(true);
		await expect(calls).toHaveTextContent("1");
		rightClick(canvas.getByTestId("ignored"));
		await expect(calls).toHaveTextContent("1");
	},
};

const InPlaceDemo = (props: { onReact: (emoji: string) => void }) => {
	const [open, setOpen] = createSignal(false);

	return (
		<div class="min-h-screen bg-background p-4">
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Open actions
			</Button>
			<MessageActionsDrawer
				open={open()}
				onOpenChange={setOpen}
				quickReactions={["👍", "❤️", "😂", "🐦"]}
				onReact={props.onReact}
				onReply={() => {}}
				onCopyText={() => {}}
			/>
		</div>
	);
};

export const MoreReactionsInPlace: Story = {
	parameters: iphone,
	render: () => {
		const [picked, setPicked] = createSignal<string[]>([]);

		return (
			<>
				<InPlaceDemo
					onReact={(emoji) => setPicked((list) => [...list, emoji])}
				/>
				<output data-testid="picked">{picked().join(",")}</output>
			</>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Open actions" }));

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		await waitFor(() => expect(dialog).toBeVisible());

		await userEvent.click(
			within(dialog).getByRole("button", { name: "More reactions" }),
		);

		await waitFor(() =>
			expect(dialog.querySelector("[data-reaction-picker]")).not.toBeNull(),
		);

		await expect(screen.getAllByRole("dialog")).toHaveLength(1);
		await new Promise((resolve) => setTimeout(resolve, 500));
		await expectNoLayoutIssues(dialog);

		const focused = document.activeElement as HTMLElement | null;

		await expect(focused?.closest("[data-emoji-key]")).toBeNull();
		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "More reactions" }),
			).toBeVisible(),
		);

		await expect(dialog).toBeVisible();

		await userEvent.click(
			within(dialog).getByRole("button", { name: "More reactions" }),
		);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Back to message actions" }),
		);

		await waitFor(() =>
			expect(dialog.querySelector("[data-reaction-picker]")).toBeNull(),
		);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "More reactions" }),
		);

		const cell = await waitFor(() => {
			const found = dialog.querySelector<HTMLButtonElement>(
				"[data-reaction-picker] [data-emoji-key]",
			);

			if (!found) throw new Error("No emoji cells yet");

			return found;
		});

		await userEvent.click(cell);

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Message actions" }),
			).toBeNull(),
		);

		await expect(
			canvas.getByTestId("picked").textContent?.length,
		).toBeGreaterThan(0);

		await expect(canvas.getByTestId("picked").textContent).not.toContain(",");
	},
};

const drawerGifToggle = fn();
const drawerLinkPreviews = fn();
const drawerViewReactions = fn();

const UtilityDrawer = (props: {
	saved: boolean;
	onViewReactions?: () => void;
}) => {
	return (
		<div class="min-h-screen bg-background py-4">
			<MessageActionsDrawer
				open
				onOpenChange={() => {}}
				quickReactions={["👍", "❤️", "😂", "🐦"]}
				onReact={fn()}
				onReply={fn()}
				onCopyText={fn()}
				gif={{
					saved: props.saved,
					onToggle: () => drawerGifToggle(!props.saved),
				}}
				onLinkPreviews={drawerLinkPreviews}
				onViewReactions={props.onViewReactions}
				onHide={fn()}
			/>
		</div>
	);
};

export const DrawerUtilityRows: Story = {
	render: () => <UtilityDrawer saved={false} />,
	parameters: iphone,
	play: async () => {
		drawerLinkPreviews.mockClear();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		await waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "Save GIF" }),
			).toBeVisible(),
		);

		await expectNoLayoutIssues(dialog);

		await expect(
			within(dialog).queryByRole("button", { name: "Reactions" }),
		).toBeNull();

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Link previews" }),
		);

		await expect(drawerLinkPreviews).toHaveBeenCalledTimes(1);
	},
};

export const DrawerReactionsRow: Story = {
	render: () => (
		<UtilityDrawer saved={false} onViewReactions={drawerViewReactions} />
	),
	parameters: iphone,
	play: async () => {
		drawerViewReactions.mockClear();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const reactions = await within(dialog).findByRole("button", {
			name: "Reactions",
		});

		await waitFor(() => expect(reactions).toBeVisible());
		await expectNoLayoutIssues(dialog);
		await userEvent.click(reactions);
		await expect(drawerViewReactions).toHaveBeenCalledTimes(1);
	},
};

export const DrawerSavedGif: Story = {
	render: () => <UtilityDrawer saved />,
	parameters: iphone,
	play: async () => {
		drawerGifToggle.mockClear();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const remove = await within(dialog).findByRole("button", {
			name: "Remove saved GIF",
		});

		await waitFor(() => expect(remove).toBeVisible());
		await userEvent.click(remove);
		await expect(drawerGifToggle).toHaveBeenCalledWith(false);
	},
};

const drawerRetry = fn();
const drawerDeletePending = fn();

export const DrawerFailedMessage: Story = {
	render: () => (
		<div class="min-h-screen bg-background py-4">
			<MessageActionsDrawer
				open
				onOpenChange={() => {}}
				onRetry={drawerRetry}
				onCopyText={fn()}
				image={{ onCopy: fn() }}
				onDelete={drawerDeletePending}
			/>
		</div>
	),
	parameters: iphone,
	play: async () => {
		drawerRetry.mockClear();
		drawerDeletePending.mockClear();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const retry = await within(dialog).findByRole("button", { name: "Retry" });

		await waitFor(() => expect(retry).toBeVisible());

		await expect(
			within(dialog)
				.getAllByRole("button")
				.map((button) => button.textContent?.trim()),
		).toEqual(["Retry", "Copy image", "Copy text", "Delete message"]);

		await expect(dialog.querySelector("[data-quick-reactions]")).toBeNull();
		await expectNoLayoutIssues(dialog);
		await userEvent.click(retry);
		await expect(drawerRetry).toHaveBeenCalledTimes(1);
	},
};

const drawerDownloadVideo = fn();

export const DrawerVideoDownload: Story = {
	render: () => (
		<div class="min-h-screen bg-background py-4">
			<MessageActionsDrawer
				open
				onOpenChange={() => {}}
				onCopyText={fn()}
				image={{ kind: "video", onDownload: drawerDownloadVideo }}
			/>
		</div>
	),
	parameters: iphone,
	play: async () => {
		drawerDownloadVideo.mockClear();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const download = await within(dialog).findByRole("button", {
			name: "Download video",
		});

		await waitFor(() => expect(download).toBeVisible());

		await expect(
			within(dialog)
				.getAllByRole("button")
				.map((button) => button.textContent?.trim()),
		).toEqual(["Download video", "Copy text"]);

		await expectNoLayoutIssues(dialog);
		await userEvent.click(download);
		await expect(drawerDownloadVideo).toHaveBeenCalledTimes(1);
	},
};

const renderRegularEmoji = (emoji: string) => {
	return (
		<span data-render-size="regular" class="text-2xl leading-none">
			{emoji}
		</span>
	);
};

const renderLargeEmoji = (emoji: string) => {
	return (
		<span data-render-size="large" class="text-3xl leading-none">
			{emoji}
		</span>
	);
};

export const DrawerQuickReactionRerender: Story = {
	render: () => {
		const [large, setLarge] = createSignal(false);

		return (
			<div class="min-h-screen bg-background py-4">
				<button
					type="button"
					data-testid="swap-render"
					class="sr-only"
					onClick={() => setLarge((value) => !value)}
				>
					Swap emoji rendering
				</button>
				<MessageActionsDrawer
					open
					onOpenChange={() => {}}
					quickReactions={["👍", "🐦"]}
					onReact={fn()}
					renderEmoji={large() ? renderLargeEmoji : renderRegularEmoji}
					onReply={fn()}
				/>
			</div>
		);
	},
	parameters: iphone,
	play: async ({ canvasElement }) => {
		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const bird = await within(dialog).findByRole("button", {
			name: "React with 🐦",
		});

		await waitFor(() => expect(bird).toBeVisible());

		const rect = bird.getBoundingClientRect();

		const press = (type: string) => {
			return bird.dispatchEvent(
				new PointerEvent(type, {
					bubbles: true,
					cancelable: true,
					pointerType: "touch",
					pointerId: 7,
					isPrimary: true,
					button: 0,
					clientX: rect.left + rect.width / 2,
					clientY: rect.top + rect.height / 2,
				}),
			);
		};

		press("pointerdown");

		await waitFor(() =>
			expect(bird.querySelector("[data-ripple-layer]")).not.toBeNull(),
		);

		press("pointerup");

		const swap = canvasElement.querySelector<HTMLElement>(
			'[data-testid="swap-render"]',
		);

		swap?.click();

		await waitFor(() =>
			expect(bird.querySelector("[data-render-size]")).toHaveAttribute(
				"data-render-size",
				"large",
			),
		);

		swap?.click();

		await waitFor(() =>
			expect(bird.querySelector("[data-render-size]")).toHaveAttribute(
				"data-render-size",
				"regular",
			),
		);

		await expect(bird.querySelectorAll("[data-render-size]")).toHaveLength(1);
		await expect(bird.textContent).toBe("🐦");
	},
};

const ReplyHandoff = () => {
	const [open, setOpen] = createSignal(false);
	let composer: HTMLTextAreaElement | undefined;

	return (
		<div class="flex min-h-screen flex-col gap-3 bg-background p-4">
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Show actions
			</Button>
			<textarea
				ref={composer}
				aria-label="Message"
				class="rounded-control border border-control-border bg-secondary p-2"
			/>
			<MessageActionsDrawer
				open={open()}
				onOpenChange={setOpen}
				onReply={() => composer?.focus()}
				onCopyText={fn()}
			/>
		</div>
	);
};

export const DrawerReplyKeepsComposerFocus: Story = {
	render: () => <ReplyHandoff />,
	parameters: iphone,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button", { name: "Show actions" });

		trigger.focus();
		trigger.click();

		const dialog = await screen.findByRole("dialog", {
			name: "Message actions",
		});

		const reply = await within(dialog).findByRole("button", { name: "Reply" });

		await waitFor(() => expect(reply).toBeVisible());

		await waitFor(
			() => expect(dialog.contains(document.activeElement)).toBe(true),
			{ timeout: 3000 },
		);

		await expectNoLayoutIssues(dialog);
		reply.click();

		const composer = canvas.getByRole("textbox", { name: "Message" });

		await expect(document.activeElement).toBe(composer);

		await waitFor(
			() =>
				expect(
					screen.queryByRole("dialog", { name: "Message actions" }),
				).toBeNull(),
			{ timeout: 3000 },
		);

		await new Promise((resolve) => setTimeout(resolve, 200));
		await expect(document.activeElement).toBe(composer);
	},
};
