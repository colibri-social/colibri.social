import { createMemo, createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
	ANCHOR_HOLD_EVENT,
	type AnchorHoldDetail,
} from "../../utils/live-anchor";
import { Button } from "../Button/Button";
import { createListMessages } from "./message-list-fixtures";
import {
	articlesOf,
	distanceOf,
	frames,
	inView,
	scrollerOf,
	scrollTo,
	settled,
	topWithin,
	visibleArticle,
} from "./message-list-story-dom";
import { ChannelView, createChannel, iphone } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Focus",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const FocusSurvivesScroll: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(2000, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await step(
			"Page Down follows the viewport after scrolling away from focus",
			async () => {
				const last = articlesOf(canvasElement).at(-1) as HTMLElement;
				const height = scroller.clientHeight;

				last.focus();

				await scrollTo(scroller, scroller.scrollTop - 2 * height);
				await expect(inView(last, scroller)).toBe(false);
				await userEvent.keyboard("{PageDown}");

				await waitFor(() =>
					expect(distanceOf(scroller)).toBeLessThan(1.5 * height),
				);

				await expect(distanceOf(scroller)).toBeGreaterThan(0);
				await userEvent.keyboard("{PageDown}{PageDown}");

				await waitFor(() =>
					expect(distanceOf(scroller)).toBeLessThanOrEqual(1),
				);
			},
		);

		await step("Arrow keys move between messages", async () => {
			const last = articlesOf(canvasElement).at(-1) as HTMLElement;

			last.focus();

			await userEvent.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");

			const focused = document.activeElement as HTMLElement;

			await expect(focused).toHaveAttribute("aria-posinset", "1997");
			await expect(focused).toHaveAttribute("tabindex", "0");
			await expect(last).toHaveAttribute("tabindex", "-1");
		});

		await step("Focus survives scrolling the row out", async () => {
			const focused = document.activeElement as HTMLElement;

			await scrollTo(scroller, 0);

			await waitFor(() =>
				expect(
					canvasElement.querySelector("[data-message-key='m0']"),
				).not.toBeNull(),
			);

			await frames(4);
			await expect(document.activeElement).toBe(focused);
			await expect(focused.isConnected).toBe(true);
			await expect(inView(focused, scroller)).toBe(false);
		});

		await step("The next arrow brings the next message into view", async () => {
			await userEvent.keyboard("{ArrowDown}");
			await frames(4);

			const next = document.activeElement as HTMLElement;

			await expect(next).toHaveAttribute("aria-posinset", "1998");
			await waitFor(() => expect(inView(next, scroller)).toBe(true));
		});

		await step(
			"Arrow navigation leaves context above the focused row",
			async () => {
				await scrollTo(scroller, scroller.scrollHeight / 2);

				const current = visibleArticle(canvasElement) as HTMLElement;

				current.focus();

				await scrollTo(
					scroller,
					scroller.scrollTop + topWithin(current, scroller),
				);

				await userEvent.keyboard("{ArrowUp}");

				const previous = document.activeElement as HTMLElement;

				await expect(previous).not.toBe(current);

				await waitFor(() =>
					expect(topWithin(previous, scroller)).toBeGreaterThan(
						scroller.clientHeight * 0.15 - 2,
					),
				);
			},
		);

		await step("Reversing direction stops the previous scroll", async () => {
			const row = document.activeElement as HTMLElement;

			// Leave just enough room for this row, but not its predecessor.
			await scrollTo(
				scroller,
				scroller.scrollTop +
					topWithin(row, scroller) -
					scroller.clientHeight * 0.15 -
					1,
			);

			await userEvent.keyboard("{ArrowUp}{ArrowDown}");
			await expect(document.activeElement).toBe(row);

			await frames(2);

			const position = scroller.scrollTop;

			await frames(8);
			await expect(scroller.scrollTop).toBe(position);
		});

		await step("Held arrows keep the focused message in view", async () => {
			const start = Number(
				document.activeElement?.getAttribute("aria-posinset"),
			);

			for (let i = 1; i <= 8; i++) {
				document.activeElement?.dispatchEvent(
					new KeyboardEvent("keydown", {
						key: "ArrowUp",
						repeat: true,
						bubbles: true,
						cancelable: true,
					}),
				);

				await frames(1);

				const row = document.activeElement as HTMLElement;

				await expect(row).toHaveAttribute("aria-posinset", String(start - i));
				await expect(topWithin(row, scroller)).toBeGreaterThanOrEqual(0);
			}
		});

		await step("Home and End reach both ends", async () => {
			await userEvent.keyboard("{Home}");

			await waitFor(() =>
				expect(document.activeElement).toHaveAttribute("aria-posinset", "1"),
			);

			const first = document.activeElement as HTMLElement;

			for (const key of ["Home", "PageUp", "ArrowUp"]) {
				await scrollTo(scroller, scroller.clientHeight / 2);
				await expect(inView(first, scroller)).toBe(false);
				await userEvent.keyboard(`{${key}}`);
				await waitFor(() => expect(inView(first, scroller)).toBe(true));
				await expect(document.activeElement).toBe(first);
			}

			await userEvent.keyboard("{End}");

			await waitFor(() =>
				expect(document.activeElement).toHaveAttribute("aria-posinset", "2000"),
			);

			await waitFor(() =>
				expect(inView(document.activeElement as HTMLElement, scroller)).toBe(
					true,
				),
			);
		});
	},
};

export const OverlayHoldsRow: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(2000, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const held = articlesOf(canvasElement).at(-1) as HTMLElement;
		const key = held.dataset.messageKey as string;
		const releases: (() => void)[] = [];

		await step("A held row stays mounted out of view", async () => {
			held.dispatchEvent(
				new CustomEvent<AnchorHoldDetail>(ANCHOR_HOLD_EVENT, {
					bubbles: true,
					detail: { release: (callback) => releases.push(callback) },
				}),
			);

			await scrollTo(scroller, 0);

			await waitFor(() =>
				expect(
					canvasElement.querySelector("[data-message-key='m0']"),
				).not.toBeNull(),
			);

			await frames(4);
			await expect(held.isConnected).toBe(true);
			await expect(inView(held, scroller)).toBe(false);
		});

		await step("Releasing the hold unmounts it", async () => {
			for (const release of releases) release();

			await waitFor(() =>
				expect(
					canvasElement.querySelector(
						`[data-message-key='${CSS.escape(key)}']`,
					),
				).toBeNull(),
			);
		});
	},
};

export const KeyboardInset: Story = {
	parameters: iphone,
	render: () => {
		const [inset, setInset] = createSignal(0);

		const channel = createChannel({
			source: createListMessages(300, { images: false }),
			paging: false,
		});

		return (
			<div class="flex h-[874px] flex-col bg-background">
				<div class="flex gap-2 p-2">
					<Button variant="secondary" onClick={() => setInset(320)}>
						Open keyboard
					</Button>
					<Button variant="secondary" onClick={() => setInset(0)}>
						Close keyboard
					</Button>
				</div>
				<div
					class="flex min-h-0 flex-col"
					style={{ height: `calc(100% - 52px - ${inset()}px)` }}
				>
					<ChannelView channel={channel} platform="mobile" height="100%" />
				</div>
			</div>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await step("Pinned content follows the keyboard", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Open keyboard" }),
			);

			await frames(3);
			await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

			await userEvent.click(
				canvas.getByRole("button", { name: "Close keyboard" }),
			);

			await frames(3);
			await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
		});

		await step("Scrolled content keeps its bottom edge", async () => {
			await scrollTo(scroller, scroller.scrollTop - 500);

			const before = distanceOf(scroller);

			await userEvent.click(
				canvas.getByRole("button", { name: "Open keyboard" }),
			);

			await frames(3);

			await expect(Math.abs(distanceOf(scroller) - before)).toBeLessThanOrEqual(
				1,
			);
		});
	},
};

const otherChannelSource = createListMessages(60, {
	images: false,
	seed: 11,
}).map((message) => ({ ...message, id: `other-${message.id}` }));

export const FocusOnChannelSwitch: Story = {
	name: "Focus after switching channels",
	render: () => {
		const first = createChannel({
			source: createListMessages(60, { images: false }),
			paging: false,
		});

		const second = createChannel({
			source: otherChannelSource,
			paging: false,
		});

		const [switched, setSwitched] = createSignal(false);
		const [removed, setRemoved] = createSignal<ReadonlySet<string>>(new Set());

		const messages = createMemo(() => {
			const gone = removed();
			const current = switched() ? second : first;

			return current.messages().filter((message) => !gone.has(message.id));
		});

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "s") setSwitched(true);
			if (event.key !== "x") return;

			const key = (event.target as HTMLElement).dataset.messageKey;

			if (key) setRemoved((gone) => new Set([...gone, key]));
		};

		return (
			<div onKeyDown={onKeyDown}>
				<ChannelView channel={{ ...first, messages }} height="700px" />
			</div>
		);
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const isArticle = () => {
			return (
				document.activeElement instanceof HTMLElement &&
				document.activeElement.matches("article[data-message-key]")
			);
		};

		await step("Switching channels leaves no message focused", async () => {
			const last = articlesOf(canvasElement).at(-1) as HTMLElement;

			last.focus();
			await userEvent.keyboard("{ArrowUp}s");

			await waitFor(() =>
				expect(
					canvasElement.querySelector("[data-message-key^='other-']"),
				).not.toBeNull(),
			);

			await frames(4);
			await expect(isArticle()).toBe(false);
		});

		await step(
			"Deleting a keyboard-focused message moves focus on",
			async () => {
				const last = articlesOf(canvasElement).at(-1) as HTMLElement;

				last.focus();
				await userEvent.keyboard("{ArrowUp}");

				const key = (document.activeElement as HTMLElement).dataset.messageKey;

				await userEvent.keyboard("x");

				await waitFor(() =>
					expect(
						canvasElement.querySelector(`[data-message-key='${key}']`),
					).toBeNull(),
				);

				await frames(4);
				await expect(isArticle()).toBe(true);
			},
		);
	},
};
