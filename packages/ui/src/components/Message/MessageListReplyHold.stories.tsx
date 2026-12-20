import { expect } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { KEYBOARD_OFFSET_EVENT, type MessageListHandle } from "./MessageList";
import { createListMessages } from "./message-list-fixtures";
import {
	articlesOf,
	distanceOf,
	frames,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
} from "./message-list-story-dom";
import { ChannelView, createChannel, iphone } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Reply hold",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const HELD_SHELL_PX = 760;

let heldHandle: MessageListHandle | undefined;

const heldRowNearTop = (canvas: HTMLElement, scroller: HTMLElement) => {
	const box = scroller.getBoundingClientRect();

	return articlesOf(canvas)
		.filter((article) => {
			const rect = article.getBoundingClientRect();

			return rect.height > 0 && rect.top >= box.top + 60;
		})
		.sort(
			(a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top,
		)[0] as HTMLElement;
};

export const ReplyHoldsRowInView: Story = {
	parameters: iphone,
	render: () => {
		const channel = createChannel({
			source: createListMessages(300, { images: false }),
			paging: false,
		});

		return (
			<div
				data-held-shell=""
				class="flex flex-col bg-background"
				style={{ height: `${HELD_SHELL_PX}px` }}
			>
				<div class="relative z-10 flex h-12 shrink-0 items-center bg-background px-4 text-sm text-foreground">
					#general
				</div>
				<div data-held-follow="" class="flex min-h-0 flex-1 flex-col">
					<ChannelView
						channel={channel}
						platform="mobile"
						height="100%"
						listProps={{
							ref: (value) => {
								heldHandle = value;
							},
						}}
					/>
					<div class="h-14 shrink-0 border-t border-border bg-background" />
				</div>
			</div>
		);
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		const shell = canvasElement.querySelector<HTMLElement>(
			"[data-held-shell]",
		) as HTMLElement;

		const follow = canvasElement.querySelector<HTMLElement>(
			"[data-held-follow]",
		) as HTMLElement;

		const handle = heldHandle as MessageListHandle;

		const offsetTo = (offset: number) => {
			follow.style.transform = offset ? `translate3d(0, ${-offset}px, 0)` : "";

			follow.dispatchEvent(
				new CustomEvent(KEYBOARD_OFFSET_EVENT, {
					bubbles: true,
					detail: offset,
				}),
			);
		};

		const reset = async () => {
			handle.releaseHold();
			offsetTo(0);
			shell.style.height = `${HELD_SHELL_PX}px`;
			await frames(2);
			handle.scrollToBottom({ smooth: false });
			await sleep(200);
		};

		await step(
			"A row the keyboard would cover is clamped into view",
			async () => {
				await scrollTo(scroller, scroller.scrollTop - 200);

				const view = scroller.getBoundingClientRect();

				const row = articlesOf(canvasElement)
					.filter((article) => {
						return article.getBoundingClientRect().bottom < view.bottom;
					})
					.at(-1) as HTMLElement;

				await expect(handle.holdInView(row.dataset.messageKey as string)).toBe(
					true,
				);

				for (let index = 1; index <= 10; index++) {
					shell.style.height = `${HELD_SHELL_PX - index * 30}px`;
					await frames(1);

					const rect = row.getBoundingClientRect();
					const box = scroller.getBoundingClientRect();

					await expect(rect.bottom).toBeLessThanOrEqual(box.bottom - 7);
					await expect(rect.top).toBeGreaterThanOrEqual(box.top);
				}

				await reset();
			},
		);

		await step(
			"The Android transform phase keeps the row in place",
			async () => {
				await scrollTo(scroller, scroller.scrollTop - 400);

				const row = heldRowNearTop(canvasElement, scroller);

				handle.holdInView(row.dataset.messageKey as string);

				const before = row.getBoundingClientRect().top;

				for (let index = 1; index <= 10; index++) {
					offsetTo(index * 30);
					await frames(1);

					await expect(
						Math.abs(row.getBoundingClientRect().top - before),
					).toBeLessThan(1);
				}

				offsetTo(0);
				shell.style.height = `${HELD_SHELL_PX - 300}px`;
				await frames(2);

				await expect(
					Math.abs(row.getBoundingClientRect().top - before),
				).toBeLessThan(1);

				await reset();
			},
		);

		await step("Touching the list releases the hold", async () => {
			await scrollTo(scroller, scroller.scrollTop - 400);

			const row = heldRowNearTop(canvasElement, scroller);

			handle.holdInView(row.dataset.messageKey as string);

			const before = row.getBoundingClientRect().top;

			scroller.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
			scroller.dispatchEvent(new TouchEvent("touchend", { bubbles: true }));
			shell.style.height = `${HELD_SHELL_PX - 200}px`;
			await frames(2);

			await expect(before - row.getBoundingClientRect().top).toBeGreaterThan(
				150,
			);

			await reset();
		});

		await step("The hold ends once the keyboard settles", async () => {
			await scrollTo(scroller, scroller.scrollTop - 400);

			const row = heldRowNearTop(canvasElement, scroller);

			handle.holdInView(row.dataset.messageKey as string);

			const before = row.getBoundingClientRect().top;

			await sleep(1100);
			shell.style.height = `${HELD_SHELL_PX - 200}px`;
			await frames(2);

			await expect(before - row.getBoundingClientRect().top).toBeGreaterThan(
				150,
			);

			await reset();
		});

		await step("Shell resizes keep the held row in place", async () => {
			await scrollTo(scroller, scroller.scrollTop - 400);

			const row = heldRowNearTop(canvasElement, scroller);

			await expect(handle.holdInView(row.dataset.messageKey as string)).toBe(
				true,
			);

			const before = row.getBoundingClientRect().top;

			for (let index = 1; index <= 10; index++) {
				shell.style.height = `${HELD_SHELL_PX - index * 30}px`;
				await frames(1);

				await expect(
					Math.abs(row.getBoundingClientRect().top - before),
				).toBeLessThan(1);
			}

			await expectNoLayoutIssues(shell);
			await reset();
		});

		await step("A pinned hold follows the bottom", async () => {
			const row = articlesOf(canvasElement).at(-3) as HTMLElement;

			await expect(handle.holdInView(row.dataset.messageKey as string)).toBe(
				true,
			);

			for (let index = 1; index <= 10; index++) {
				shell.style.height = `${HELD_SHELL_PX - index * 4}px`;
				await frames(2);

				await expect(distanceOf(scroller)).toBeLessThan(1);
			}

			await expect(handle.isAtBottom()).toBe(true);
			await reset();
		});

		await step("A pinned hold stops at the held row", async () => {
			const row = heldRowNearTop(canvasElement, scroller);

			handle.holdInView(row.dataset.messageKey as string);

			for (let index = 1; index <= 10; index++) {
				shell.style.height = `${HELD_SHELL_PX - index * 30}px`;
				await frames(1);

				await expect(row.getBoundingClientRect().top).toBeGreaterThanOrEqual(
					scroller.getBoundingClientRect().top + 7,
				);
			}

			await expect(handle.isAtBottom()).toBe(false);
			await reset();
		});

		await step("Growing back after a pinned hold never jumps up", async () => {
			const row = articlesOf(canvasElement).at(-3) as HTMLElement;

			handle.holdInView(row.dataset.messageKey as string);

			for (let index = 1; index <= 10; index++) {
				shell.style.height = `${HELD_SHELL_PX - index * 4}px`;
				await frames(1);
			}

			handle.releaseHold();

			const last = articlesOf(canvasElement).at(-1) as HTMLElement;

			let previous = last.getBoundingClientRect().bottom;

			for (let index = 9; index >= 0; index--) {
				shell.style.height = `${HELD_SHELL_PX - index * 4}px`;
				await frames(1);

				const bottom = last.getBoundingClientRect().bottom;

				await expect(bottom).toBeGreaterThanOrEqual(previous - 0.5);

				previous = bottom;
			}

			await reset();
		});
	},
};
