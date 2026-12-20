import { createSignal } from "solid-js";
import { expect, fireEvent, userEvent, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { RichTextProvider } from "./context";
import { build, f, mark } from "./fixtures";
import { RichTextRenderer } from "./RichText";
import { Frame, resolvers } from "./story-setup";

const meta = {
	title: "Messaging/Rich text/Emoji",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const JumboEmoji: Story = {
	render: () => (
		<>
			<Frame value={{ text: "🎉🐦‍🔥 🇩🇪", facets: [] }} />
			<Frame value={{ text: "🎉 nice", facets: [] }} />
		</>
	),
	play: async ({ canvasElement }) => {
		const [jumbo, inline] = Array.from(
			canvasElement.querySelectorAll("[data-rich-text]"),
		);

		await expect(jumbo).toHaveAttribute("data-jumbo");
		await expect(inline).not.toHaveAttribute("data-jumbo");
	},
};

const emojiRect = (root: Element, emoji: string) => {
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);

	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const index = node.textContent?.indexOf(emoji) ?? -1;

		if (index < 0) continue;

		const range = document.createRange();

		range.setStart(node, index);
		range.setEnd(node, index + emoji.length);

		return range.getBoundingClientRect();
	}

	throw new Error(`${emoji} not found`);
};

const emojiButton = (root: Element, emoji: string) => {
	const element = root.querySelector<HTMLElement>(
		`[data-emoji-button][data-emoji="${emoji}"]`,
	);

	if (!element) throw new Error(`${emoji} not found`);

	return element;
};

const EMOJI_LINE = build(["Look at this ", "🐦", " bird and this text."]);

export const EmojiInfoDesktop: Story = {
	render: () => <Frame value={EMOJI_LINE} platform="desktop" />,
	parameters: { viewport: { defaultViewport: "responsive" } },
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]") as Element;
		const bird = emojiButton(root, "🐦");

		await expect(bird).toHaveAttribute("role", "button");
		await expect(bird).toHaveAccessibleName(":bird:");
		await expect(getComputedStyle(bird).cursor).toBe("pointer");
		await expect(root.textContent).toContain("Look at this 🐦 bird");
		await userEvent.click(bird);

		await waitFor(() =>
			expect(document.querySelector("[data-emoji-info]")).toHaveTextContent(
				":bird:",
			),
		);

		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(document.querySelector("[data-emoji-info]")).toBeNull(),
		);

		const textRect = emojiRect(root, "text");

		await fireEvent.click(root, {
			clientX: textRect.left + 2,
			clientY: textRect.top + textRect.height / 2,
		});

		await expect(document.querySelector("[data-emoji-info]")).toBeNull();
	},
};

export const EmojiInfoKeyboard: Story = {
	render: () => <Frame value={EMOJI_LINE} platform="desktop" />,
	parameters: { viewport: { defaultViewport: "responsive" } },
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]") as Element;
		const bird = emojiButton(root, "🐦");

		bird.focus();
		await expect(document.activeElement).toBe(bird);
		await userEvent.keyboard("{Enter}");

		await waitFor(() =>
			expect(document.querySelector("[data-emoji-info]")).toHaveTextContent(
				":bird:",
			),
		);

		await userEvent.keyboard("{Escape}");

		await waitFor(() =>
			expect(document.querySelector("[data-emoji-info]")).toBeNull(),
		);

		await waitFor(() => expect(document.activeElement).toBe(bird));
		await userEvent.keyboard(" ");

		await waitFor(() =>
			expect(document.querySelector("[data-emoji-info]")).toHaveTextContent(
				":bird:",
			),
		);

		await userEvent.keyboard("{Escape}");
	},
};

let rerenderListLine: (() => void) | undefined;

const ListFrame = () => {
	const [value, setValue] = createSignal(EMOJI_LINE);

	rerenderListLine = () =>
		setValue(build(["Look at this ", "🐦", " bird and this text."]));

	return (
		<RichTextProvider value={{ ...resolvers, platform: "desktop" }}>
			<div
				data-story-scroller=""
				class="h-80 overflow-y-auto bg-background p-4 text-base leading-message text-foreground"
			>
				<div class="h-60" />
				<article data-message-key="m1">
					<RichTextRenderer value={value()} />
				</article>
				<div class="h-[200vh]" />
			</div>
		</RichTextProvider>
	);
};

const sitsAbove = (info: Element, anchor: Element) => {
	const box = info.getBoundingClientRect();
	const target = anchor.getBoundingClientRect();

	return (
		box.bottom <= target.top &&
		target.top - box.bottom < 40 &&
		Math.abs(box.left + box.width / 2 - (target.left + target.width / 2)) < 160
	);
};

export const EmojiInfoFollowsListRerender: Story = {
	render: () => <ListFrame />,
	parameters: { viewport: { defaultViewport: "responsive" } },
	play: async ({ canvasElement, step }) => {
		const scroller = canvasElement.querySelector(
			"[data-story-scroller]",
		) as HTMLElement;

		const rowRoot = () => {
			return canvasElement.querySelector("[data-rich-text]") as Element;
		};

		const info = () => {
			return document.querySelector("[data-emoji-info]");
		};

		const first = emojiButton(rowRoot(), "🐦");

		await step("Opens above the emoji", async () => {
			await userEvent.click(first);
			await waitFor(() => expect(info()).not.toBeNull());

			await waitFor(() =>
				expect(sitsAbove(info() as Element, first)).toBe(true),
			);
		});

		await step("Stays on the emoji when the row re-renders", async () => {
			rerenderListLine?.();
			await waitFor(() => expect(first.isConnected).toBe(false));

			const next = emojiButton(rowRoot(), "🐦");

			await expect(next).not.toBe(first);

			await waitFor(() =>
				expect(sitsAbove(info() as Element, next)).toBe(true),
			);
		});

		await step("Follows the emoji while the list scrolls", async () => {
			scroller.scrollTop = 80;

			const next = emojiButton(rowRoot(), "🐦");

			await waitFor(() =>
				expect(sitsAbove(info() as Element, next)).toBe(true),
			);
		});

		await step("Closes once the emoji scrolls out", async () => {
			scroller.scrollTop = 600;
			await waitFor(() => expect(info()).toBeNull());
		});
	},
};

export const EmojiInfoMobile: Story = {
	render: () => <Frame value={EMOJI_LINE} platform="mobile" />,
	play: async ({ canvasElement }) => {
		const root = canvasElement.querySelector("[data-rich-text]") as Element;

		await userEvent.click(emojiButton(root, "🐦"));

		await waitFor(() =>
			expect(
				document.querySelector("[data-corvu-drawer-content]"),
			).toHaveTextContent(":bird:"),
		);
	},
};

export const EmojiInCodeAndLinks: Story = {
	render: () => (
		<Frame
			value={build([
				mark("code 🐦", f.code),
				" ",
				mark("link 🐦", f.link("https://example.com")),
				" plain 🐦",
			])}
		/>
	),
	play: async ({ canvasElement }) => {
		const buttons = canvasElement.querySelectorAll("[data-emoji-button]");

		await expect(buttons.length).toBe(1);
		await expect(buttons[0].closest("code, a")).toBeNull();
	},
};

const POOPLE = [
	"Poople #490 6/5",
	"⬜⬜⬜⬜",
	"⬜🟫⬜⬜",
	"⬜🟫⬜⬜",
	"🟫🟫⬜⬜",
	"🟫🟫⬜⬜",
	"🟫🟫🟫⬜",
].join("\n");

const SPACED_GRID = "Result\n\n🟫🟫\n🟫🟫\n\nDone";

const roots = (canvasElement: HTMLElement) => {
	return Array.from(
		canvasElement.querySelectorAll<HTMLElement>("[data-rich-text]"),
	);
};

const lineHeightOf = (element: HTMLElement) => {
	return Number.parseFloat(getComputedStyle(element).lineHeight);
};

export const EmojiGrid: Story = {
	render: () => (
		<>
			<Frame value={{ text: POOPLE, facets: [] }} />
			<Frame value={{ text: SPACED_GRID, facets: [] }} />
			<Frame value={{ text: "nice 🎉\n🎉🎉\nok", facets: [] }} />
		</>
	),
	play: async ({ canvasElement }) => {
		const [grid, spaced, mixed] = roots(canvasElement);
		const blocks = grid.querySelectorAll("[data-emoji-line]");
		const lineHeight = lineHeightOf(grid);
		const block = blocks[0].getBoundingClientRect();
		const offset = block.top - grid.getBoundingClientRect().top;

		await expect(blocks.length).toBe(1);

		await expect(blocks[0].textContent).toBe(
			POOPLE.split("\n").slice(1).join("\n"),
		);

		await expect(grid.textContent).toBe(POOPLE);
		await expect(grid.innerText).toBe(POOPLE);
		await expect(Math.abs(offset - lineHeight)).toBeLessThan(2);
		await expect(block.height).toBeLessThan(6 * lineHeight * 0.85);

		const spacedBlock = spaced.querySelector("[data-emoji-line]");
		const spacedRect = spaced.getBoundingClientRect();
		const spacedTop = spacedBlock?.getBoundingClientRect().top ?? 0;
		const spacedBottom = spacedBlock?.getBoundingClientRect().bottom ?? 0;

		await expect(spaced.textContent).toBe(SPACED_GRID);
		await expect(spaced.innerText).toBe(SPACED_GRID);

		await expect(
			Math.abs(spacedTop - spacedRect.top - 2 * lineHeight),
		).toBeLessThan(2);

		await expect(
			Math.abs(spacedRect.bottom - spacedBottom - 2 * lineHeight),
		).toBeLessThan(2);

		await expect(mixed.querySelector("[data-emoji-line]")).toBeNull();
	},
};
