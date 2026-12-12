import { createMemo, createSignal, Show } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import {
	ANCHOR_HOLD_EVENT,
	type AnchorHoldDetail,
} from "../../utils/live-anchor";
import { MediaGrid, type MediaItem } from "../Attachments/MediaGrid";
import { fixtureImage } from "../Attachments/story-fixtures";
import { Button } from "../Button/Button";
import { COMPOSER_TYPING_INSET, Composer } from "../Composer/Composer";
import {
	JUMP_HIDE_VIEWPORTS,
	JUMP_SHOW_VIEWPORTS,
	KEYBOARD_OFFSET_EVENT,
	MessageList,
	type MessageListHandle,
	OLDER_PREFETCH_VIEWPORTS,
} from "./MessageList";
import { MessageRow } from "./MessageRow";
import {
	createListMessage,
	createListMessages,
	type ListFixtureMessage,
} from "./message-list-fixtures";
import {
	articlesOf,
	ChannelView,
	createChannel,
	distanceOf,
	FixtureRow,
	frames,
	inView,
	iphone,
	receiveButton,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
	topWithin,
	visibleArticle,
} from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Channel: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				toolbar={(handle) => (
					<>
						{receiveButton(channel)}
						<Button
							variant="secondary"
							onClick={() => {
								channel.receive(0);
								handle()?.scrollToBottom();
							}}
						>
							Send message
						</Button>
						<Button
							variant="secondary"
							onClick={() => {
								channel.openAround(5000);
								handle()?.jumpTo("m5000");
							}}
						>
							Jump to message 5000
						</Button>
					</>
				)}
			/>
		);
	},
};

export const ChannelMobile: Story = {
	parameters: iphone,
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				platform="mobile"
				toolbar={() => receiveButton(channel)}
			/>
		);
	},
};

export const ScrollUpSurvivesResizeBeforeScrollEvent: Story = {
	render: () => {
		const channel = createChannel({ paging: false });

		return <ChannelView channel={channel} height="800px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

		const feed = canvasElement.querySelector<HTMLElement>(
			"[data-message-feed]",
		) as HTMLElement;

		const before = scroller.scrollTop;
		const up = scroller.clientHeight * (JUMP_SHOW_VIEWPORTS + 0.1);

		scroller.scrollTop = before - up;
		feed.style.setProperty("--resize-probe", "1");
		await Promise.resolve();
		await expect(scroller.scrollTop).toBeLessThanOrEqual(before - up + 1);
		await frames(3);
		await expect(distanceOf(scroller)).toBeGreaterThan(up - 100);

		await waitFor(() =>
			expect(jumpCardOf(canvasElement)).toHaveAttribute("data-visible"),
		);
	},
};

export const BoundedDom: Story = {
	render: () => {
		const channel = createChannel({ paging: false });

		return <ChannelView channel={channel} height="800px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
		await expect(articlesOf(canvasElement).length).toBeLessThan(120);

		const feed = canvasElement.querySelector("[role='feed']") as HTMLElement;

		await expect(feed).toHaveAccessibleName("Messages in general");

		const last = articlesOf(canvasElement).at(-1) as HTMLElement;

		await expect(last).toHaveAttribute("aria-setsize", "10000");
		await expect(last).toHaveAttribute("aria-posinset", "10000");
		await expect(last).toHaveAttribute("tabindex", "0");

		await scrollTo(scroller, scroller.scrollHeight / 2);
		await waitFor(() => expect(visibleArticle(canvasElement)).toBeDefined());
		await expect(articlesOf(canvasElement).length).toBeLessThan(120);

		const middle = visibleArticle(canvasElement) as HTMLElement;
		const position = Number(middle.getAttribute("aria-posinset"));

		await expect(position).toBeGreaterThan(1000);
		await expect(position).toBeLessThan(9000);

		await scrollTo(scroller, 0);

		await waitFor(() =>
			expect(
				canvasElement.querySelector("[data-message-key='m0']"),
			).not.toBeNull(),
		);

		await expect(articlesOf(canvasElement).length).toBeLessThan(120);
	},
};

export const PinnedOnAppend: Story = {
	render: () => {
		const channel = createChannel({ source: createListMessages(300) });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={() => receiveButton(channel)}
			/>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const receive = canvas.getByRole("button", { name: "Receive message" });

		await step("Stays pinned while at the bottom", async () => {
			await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

			for (let index = 0; index < 3; index++) {
				await userEvent.click(receive);
				await frames(2);
			}

			await waitFor(() => {
				expect(
					canvasElement.querySelector("[data-message-key='live3']"),
				).not.toBeNull();

				expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
			});

			const last = canvasElement.querySelector(
				"[data-message-key='live3']",
			) as HTMLElement;

			await expect(inView(last, scroller)).toBe(true);
		});

		await step(
			"Holds position and counts unseen when scrolled up",
			async () => {
				await scrollTo(scroller, scroller.scrollTop - 600);

				const before = scroller.scrollTop;

				await userEvent.click(receive);
				await frames(4);

				await expect(Math.abs(scroller.scrollTop - before)).toBeLessThanOrEqual(
					1,
				);

				const jump = await waitFor(() => {
					const button = canvas.getByRole("button", {
						name: "Jump to bottom",
					});

					expect(button).toHaveAccessibleDescription("1 new message");

					return button;
				});

				await userEvent.click(receive);

				await waitFor(() =>
					expect(jump).toHaveAccessibleDescription("2 new messages"),
				);

				await userEvent.click(jump);

				await waitFor(
					() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1),
					{ timeout: 3000 },
				);

				await waitFor(() =>
					expect(
						canvasElement.querySelector("[data-message-list-jump]"),
					).not.toHaveAttribute("data-visible"),
				);
			},
		);
	},
};

export const ScrollsAfterSend: Story = {
	name: "Scrolls after sending",
	render: () => {
		const channel = createChannel({ paging: false });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button
						variant="secondary"
						onClick={() => {
							handle()?.scrollToBottom({ smooth: false });
							channel.receive(0);
							handle()?.scrollToBottom({ smooth: false });
						}}
					>
						Send message
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Send message" }));
		await sleep(1500);

		await expect(getComputedStyle(scroller).overflowY).toBe("auto");

		const before = scroller.scrollTop;

		await scrollTo(scroller, before - 400);

		await expect(scroller.scrollTop).toBeLessThan(before);
	},
};

const growingTail = createListMessages(400, { images: false }).map(
	(message, index) =>
		index < 340
			? message
			: {
					...message,
					image: { width: 320, height: 220, delay: 120 + (index % 5) * 40 },
				},
);

export const JumpToBottomGrowingRows: Story = {
	name: "Jump to bottom with growing rows",
	render: () => {
		const channel = createChannel({ source: growingTail, paging: false });

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await sleep(600);
		await scrollTo(scroller, scroller.scrollHeight * 0.1);
		await sleep(300);

		const jump = await waitFor(() =>
			canvas.getByRole("button", { name: "Jump to bottom" }),
		);

		await userEvent.click(jump);

		for (let step = 0; step < 20; step++) {
			scroller.scrollTop -= 30;
			await frames(1);
		}

		await sleep(1500);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

		const last = canvasElement.querySelector(
			"[data-message-key='m399']",
		) as HTMLElement;

		await expect(inView(last, scroller)).toBe(true);
	},
};

export const HoldsSmallScrollUp: Story = {
	name: "Holds a small scroll up",
	render: () => {
		const channel = createChannel({ source: createListMessages(300) });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={() => receiveButton(channel)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

		scroller.dispatchEvent(
			new WheelEvent("wheel", { deltaY: -20, bubbles: true }),
		);

		scroller.scrollTop -= 20;
		await frames(3);

		const viewportTop = scroller.getBoundingClientRect().top;

		const anchor = Array.from(
			scroller.querySelectorAll<HTMLElement>("[data-index]"),
		).find((row) => row.getBoundingClientRect().bottom > viewportTop + 50);

		if (!anchor) throw new Error("no visible row");

		const before = anchor.getBoundingClientRect().top;
		const receive = canvas.getByRole("button", { name: "Receive message" });

		for (let index = 0; index < 3; index++) {
			await userEvent.click(receive);
			await sleep(300);
		}

		await sleep(1200);
		await expect(anchor.isConnected).toBe(true);

		await expect(
			Math.abs(anchor.getBoundingClientRect().top - before),
		).toBeLessThanOrEqual(1);

		await expect(distanceOf(scroller)).toBeGreaterThan(20);

		scroller.dispatchEvent(
			new WheelEvent("wheel", { deltaY: 400, bubbles: true }),
		);

		scroller.scrollTop = scroller.scrollHeight;
		await frames(3);
		await userEvent.click(receive);
		await waitFor(() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1));
	},
};

export const PrependKeepsPosition: Story = {
	render: () => {
		const channel = createChannel();

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const root = canvasElement.querySelector(
			"[data-story-root]",
		) as HTMLElement;

		const scroller = scrollerOf(canvasElement);

		await expect(root.dataset.loaded).toBe("120");

		const skeleton = canvasElement.querySelector(
			"[data-message-list-skeleton='top']",
		) as HTMLElement;

		await expect(skeleton).not.toBeNull();

		const feed = canvasElement.querySelector("[role='feed']") as HTMLElement;

		await scrollTo(scroller, feed.offsetTop + 150);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const key = anchor.dataset.messageKey;
		const position = Number(anchor.getAttribute("aria-posinset"));
		const before = topWithin(anchor, scroller);

		await waitFor(() => expect(root.dataset.loaded).toBe("220"), {
			timeout: 3000,
		});

		await frames(4);

		const after = canvasElement.querySelector(
			`[data-message-key='${key}']`,
		) as HTMLElement;

		await expect(after).toBe(anchor);
		await expect(Math.abs(topWithin(after, scroller) - before)).toBeLessThan(1);

		await expect(after).toHaveAttribute(
			"aria-posinset",
			String(position + 100),
		);
	},
};

export const ResizeAboveKeepsPosition: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(400, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await scrollTo(scroller, scroller.scrollHeight / 2);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const before = topWithin(anchor, scroller);
		const box = scroller.getBoundingClientRect();

		const above = articlesOf(canvasElement).find(
			(article) => article.getBoundingClientRect().bottom < box.top - 4,
		) as HTMLElement;

		await expect(above).toBeDefined();

		const growth = document.createElement("div");

		growth.style.height = "180px";
		above.append(growth);
		await frames(4);

		await expect(Math.abs(topWithin(anchor, scroller) - before)).toBeLessThan(
			1,
		);

		growth.style.height = "20px";
		await frames(4);

		await expect(Math.abs(topWithin(anchor, scroller) - before)).toBeLessThan(
			1,
		);
	},
};

export const ResizeAtTopEdgeKeepsPosition: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(400, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await scrollTo(scroller, scroller.scrollHeight / 2);

		const box = scroller.getBoundingClientRect();

		const edge = articlesOf(canvasElement).find(
			(article) => article.getBoundingClientRect().bottom > box.top + 4,
		) as HTMLElement;

		const rect = edge.getBoundingClientRect();

		await scrollTo(
			scroller,
			scroller.scrollTop + rect.top + rect.height / 2 - box.top,
		);

		await sleep(250);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const before = topWithin(anchor, scroller);
		const growth = document.createElement("div");

		growth.style.height = "120px";
		edge.append(growth);
		await frames(4);

		await expect(Math.abs(topWithin(anchor, scroller) - before)).toBeLessThan(
			1,
		);

		growth.style.height = "0px";
		await frames(4);

		await expect(Math.abs(topWithin(anchor, scroller) - before)).toBeLessThan(
			1,
		);
	},
};

export const FastScrollShowsRows: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(400, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const feed = canvasElement.querySelector("[role='feed']") as HTMLElement;
		const hidden: string[] = [];

		const watcher = new MutationObserver((records) => {
			for (const record of records) {
				for (const node of record.addedNodes) {
					if (
						node instanceof HTMLElement &&
						node.style.visibility === "hidden"
					) {
						hidden.push(node.dataset.index ?? "");
					}
				}
			}
		});

		watcher.observe(feed, { childList: true });

		await scrollTo(scroller, scroller.scrollHeight / 2);
		await scrollTo(scroller, scroller.scrollHeight / 4);
		watcher.disconnect();

		await expect(hidden).toEqual([]);
	},
};

let importChannel: ReturnType<typeof createChannel> | undefined;

const renderImportChannel = () => {
	importChannel = createChannel({
		source: createListMessages(300, { images: false }),
		paging: false,
	});

	return <ChannelView channel={importChannel} height="700px" />;
};

const indexOfArticle = (article: HTMLElement) => {
	return (
		importChannel
			?.all()
			.findIndex((entry) => entry.id === article.dataset.messageKey) ?? -1
	);
};

const watchTop = async (
	canvas: HTMLElement,
	key: string | undefined,
	count: number,
) => {
	const scroller = scrollerOf(canvas);
	const tops: number[] = [];

	for (let frame = 0; frame < count; frame++) {
		await frames(1);

		const row = canvas.querySelector(
			`[data-message-key='${key}']`,
		) as HTMLElement;

		tops.push(topWithin(row, scroller));
	}

	return tops;
};

export const ImportAboveKeepsPosition: Story = {
	render: renderImportChannel,
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await scrollTo(scroller, scroller.scrollHeight / 2);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const key = anchor.dataset.messageKey;
		const before = topWithin(anchor, scroller);
		const index = indexOfArticle(anchor);

		await expect(index).toBeGreaterThan(20);

		importChannel?.importAt(index - 3, 6);
		importChannel?.importAt(index - 12, 4);

		const early = await watchTop(canvasElement, key, 2);

		importChannel?.importAt(index - 2, 5);

		const late = await watchTop(canvasElement, key, 8);

		for (const top of [...early, ...late]) {
			await expect(Math.abs(top - before)).toBeLessThan(1);
		}

		await expectNoLayoutIssues(canvasElement);
	},
};

export const ImportWhilePinned: Story = {
	render: renderImportChannel,
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);

		const last = articlesOf(canvasElement).at(-1) as HTMLElement;
		const index = indexOfArticle(last);

		importChannel?.importAt(index - 4, 6);
		await frames(1);
		importChannel?.importAt(index - 40, 6);
		await frames(6);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
	},
};

export const GrowsWhilePinned: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(200, { images: false }),
			paging: false,
		});

		return <ChannelView channel={channel} height="600px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const last = articlesOf(canvasElement).at(-1) as HTMLElement;
		const growth = document.createElement("div");

		growth.style.height = "240px";
		last.append(growth);
		await frames(3);
		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
	},
};

export const StaysPinnedThroughWidthChange: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(200, { images: false }),
			paging: false,
		});

		return (
			<div data-width-shell="" style={{ width: "900px" }}>
				<ChannelView channel={channel} height="600px" />
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		const shell = canvasElement.querySelector(
			"[data-width-shell]",
		) as HTMLElement;

		for (const width of ["340px", "900px", "340px"]) {
			shell.style.width = width;
			await sleep(400);
			await frames(2);
			await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
		}
	},
};

export const ImagesLoadWhilePinned: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(150, { seed: 11 }),
			paging: false,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await sleep(800);
		await frames(2);
		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
	},
};

export const JumpToMessage: Story = {
	render: () => {
		const channel = createChannel({ paging: false });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button variant="secondary" onClick={() => handle()?.jumpTo("m1234")}>
						Jump to message 1234
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: "Jump to message 1234" }),
		);

		const target = await waitFor(
			() => {
				const element = canvasElement.querySelector(
					"[data-message-key='m1234']",
				) as HTMLElement;

				expect(element).not.toBeNull();
				expect(inView(element, scroller)).toBe(true);
				expect(element).toHaveAttribute("data-highlight", "jumped");

				return element;
			},
			{ timeout: 3000 },
		);

		const rect = target.getBoundingClientRect();
		const box = scroller.getBoundingClientRect();

		await expect(rect.top).toBeGreaterThanOrEqual(box.top);
		await expect(rect.bottom).toBeLessThanOrEqual(box.bottom);
		await expect(target).toHaveAttribute("tabindex", "0");

		await expect(
			canvasElement.querySelector("[data-message-list-jump]"),
		).toHaveAttribute("data-visible");
	},
};

export const TouchStopsScroll: Story = {
	render: () => {
		const channel = createChannel({ paging: false });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button
						variant="secondary"
						onClick={() => handle()?.scrollToBottom({ smooth: true })}
					>
						Scroll to bottom
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await scrollTo(scroller, scroller.scrollTop - scroller.clientHeight * 2);

		await userEvent.click(
			canvas.getByRole("button", { name: "Scroll to bottom" }),
		);

		await waitFor(() =>
			expect(distanceOf(scroller)).toBeLessThan(scroller.clientHeight * 1.9),
		);

		scroller.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));

		const stoppedAt = scroller.scrollTop;

		await sleep(400);
		await expect(Math.abs(scroller.scrollTop - stoppedAt)).toBeLessThan(2);
		await expect(distanceOf(scroller)).toBeGreaterThan(50);
	},
};

export const JumpIntoHistory: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button
						variant="secondary"
						onClick={() => {
							channel.openAround(5000);
							handle()?.jumpTo("m5000");
						}}
					>
						Jump to message 5000
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await step("Opens a window around the target", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Jump to message 5000" }),
			);

			await waitFor(
				() => {
					const target = canvasElement.querySelector(
						"[data-message-key='m5000']",
					) as HTMLElement;

					expect(target).not.toBeNull();
					expect(inView(target, scroller)).toBe(true);
					expect(target).toHaveAttribute("data-highlight", "jumped");
				},
				{ timeout: 3000 },
			);

			await expect(
				canvasElement.querySelector("[data-message-list-skeleton='bottom']"),
			).not.toBeNull();

			await waitFor(() =>
				expect(
					canvas.getByRole("button", { name: "Jump to present" }),
				).toBeVisible(),
			);
		});

		await step("Returns to the present", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Jump to present" }),
			);

			await waitFor(
				() => {
					const last = canvasElement.querySelector(
						"[data-message-key='m9999']",
					) as HTMLElement;

					expect(last).not.toBeNull();
					expect(inView(last, scroller)).toBe(true);
					expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
				},
				{ timeout: 8000 },
			);
		});
	},
};

export const JumpWhileHistoryLoads: Story = {
	render: () => {
		const channel = createChannel({ delay: 40 });

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button
						variant="secondary"
						onClick={() => {
							handle()?.jumpTo("m9980");
							channel.loadOlder();
						}}
					>
						Jump to message 9980
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: "Jump to message 9980" }),
		);

		await waitFor(
			() => {
				const target = canvasElement.querySelector(
					"[data-message-key='m9980']",
				) as HTMLElement;

				expect(target).not.toBeNull();
				expect(inView(target, scroller)).toBe(true);
				expect(target).toHaveAttribute("data-highlight", "jumped");
			},
			{ timeout: 3000 },
		);
	},
};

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
		const last = articlesOf(canvasElement).at(-1) as HTMLElement;

		await step("Arrow keys move between messages", async () => {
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

		await step("Home and End reach both ends", async () => {
			await userEvent.keyboard("{Home}");

			await waitFor(() =>
				expect(document.activeElement).toHaveAttribute("aria-posinset", "1"),
			);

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

export const PrefetchesOlderTwoScreensAhead: Story = {
	name: "Prefetches older messages two screens ahead",
	render: () => {
		const [requests, setRequests] = createSignal(0);

		return (
			<div
				class="flex h-[600px] min-h-0 flex-col bg-background text-foreground"
				data-requests={requests()}
			>
				<MessageList
					label="Prefetch"
					messages={createListMessages(200, { images: false })}
					getKey={(message: ListFixtureMessage) => message.id}
					hasOlder
					onLoadOlder={() => setRequests((count) => count + 1)}
				>
					{(entry) => <FixtureRow entry={entry} platform="desktop" />}
				</MessageList>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const root = canvasElement.querySelector("[data-requests]") as HTMLElement;
		const scroller = scrollerOf(canvasElement);
		const feed = canvasElement.querySelector("[role='feed']") as HTMLElement;
		const reach = scroller.clientHeight * OLDER_PREFETCH_VIEWPORTS;

		await scrollTo(scroller, feed.offsetTop + reach + 120);
		await frames(4);
		await expect(root.dataset.requests).toBe("0");
		await scrollTo(scroller, feed.offsetTop + reach - 120);
		await waitFor(() => expect(root.dataset.requests).toBe("1"));
	},
};

export const LoadingStates: Story = {
	render: () => (
		<div class="grid h-dvh grid-cols-2 gap-4 bg-background p-4 text-foreground">
			<div
				class="flex min-h-0 flex-col border border-border"
				data-case="initial"
			>
				<MessageList
					label="Loading messages"
					messages={[]}
					getKey={(message: ListFixtureMessage) => message.id}
					hasOlder
					loadingOlder
				>
					{(entry) => <FixtureRow entry={entry} platform="desktop" />}
				</MessageList>
			</div>
			<div
				class="flex min-h-0 flex-col border border-border"
				data-case="history"
			>
				<MessageList
					label="Older messages"
					messages={createListMessages(30, { images: false })}
					getKey={(message) => message.id}
					hasOlder
					hasNewer
				>
					{(entry) => <FixtureRow entry={entry} platform="desktop" />}
				</MessageList>
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const initial = canvasElement.querySelector(
			"[data-case='initial']",
		) as HTMLElement;

		await expect(initial.querySelector("[role='feed']")).toHaveAttribute(
			"aria-busy",
			"true",
		);

		await expect(
			initial.querySelectorAll("[data-message-skeleton]").length,
		).toBeGreaterThan(6);

		const history = canvasElement.querySelector(
			"[data-case='history']",
		) as HTMLElement;

		await expect(
			history.querySelector("[data-message-list-skeleton='top']"),
		).not.toBeNull();

		await expect(
			history.querySelector("[data-message-list-skeleton='bottom']"),
		).not.toBeNull();

		await expect(
			within(history).getByRole("button", { name: "Jump to present" }),
		).toBeInTheDocument();

		const article = history.querySelector("article") as HTMLElement;

		await expect(article).toHaveAttribute("aria-setsize", "-1");
	},
};

const DIVIDER_NOW = new Date(2026, 9, 7, 12, 0);

const dividerMessages = [
	createListMessage("a", "Two days ago", new Date(2026, 9, 5, 9, 0)),
	createListMessage("b", "Yesterday morning", new Date(2026, 9, 6, 9, 0)),
	createListMessage("c", "Still yesterday", new Date(2026, 9, 6, 9, 1)),
	createListMessage("d", "Today first", new Date(2026, 9, 7, 9, 0)),
	createListMessage("e", "Today second", new Date(2026, 9, 7, 9, 1)),
	createListMessage("f", "Today third", new Date(2026, 9, 7, 9, 2)),
];

export const Dividers: Story = {
	render: () => (
		<div class="flex h-dvh flex-col bg-background text-foreground">
			<MessageList
				label="Messages in general"
				messages={dividerMessages}
				getKey={(message) => message.id}
				unreadAfter="e"
				now={DIVIDER_NOW}
				locale="en-GB"
			>
				{(entry) => (
					<MessageRow
						author={{ name: entry().message.name }}
						timestamp={entry().message.timestamp}
						now={DIVIDER_NOW}
						locale="en-GB"
						continuation={entry().continuation}
					>
						{entry().message.text}
					</MessageRow>
				)}
			</MessageList>
		</div>
	),
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const labels = Array.from(
			canvasElement.querySelectorAll("[data-day-divider]"),
		).map((divider) => divider.textContent);

		await expect(labels).toEqual(["Yesterday", "Today"]);

		const unread = canvasElement.querySelector(
			"[data-new-messages]",
		) as HTMLElement;

		const item = unread.closest("[data-message-list-item]") as HTMLElement;
		const article = item.querySelector("article") as HTMLElement;

		await expect(article).toHaveAttribute("data-message-key", "f");
		await expect(article).not.toHaveAttribute("data-continuation");

		const previous = canvasElement.querySelector(
			"[data-message-key='e']",
		) as HTMLElement;

		await expect(previous).toHaveAttribute("data-continuation");
	},
};

const SEAM_LABEL =
	"Moved to Spaces by @lou.colibri.social on 20 October 2026. Messages above are read-only.";

export const MigrationSeam: Story = {
	render: () => (
		<div class="flex h-dvh flex-col bg-background text-foreground">
			<MessageList
				label="Messages in general"
				messages={dividerMessages}
				getKey={(message) => message.id}
				seamAfter="d"
				seamLabel={SEAM_LABEL}
				now={DIVIDER_NOW}
				locale="en-GB"
			>
				{(entry) => (
					<MessageRow
						author={{ name: entry().message.name }}
						timestamp={entry().message.timestamp}
						now={DIVIDER_NOW}
						locale="en-GB"
						continuation={entry().continuation}
					>
						{entry().message.text}
					</MessageRow>
				)}
			</MessageList>
		</div>
	),
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const seams = canvasElement.querySelectorAll("[data-migration-divider]");

		await expect(seams).toHaveLength(1);

		const seam = seams[0] as HTMLElement;

		await expect(seam).toHaveTextContent(SEAM_LABEL);

		const item = seam.closest("[data-message-list-item]") as HTMLElement;

		await expect(item.querySelector("article")).toHaveAttribute(
			"data-message-key",
			"d",
		);

		const after = canvasElement.querySelector(
			"[data-message-key='e']",
		) as HTMLElement;

		await expect(after).not.toHaveAttribute("data-continuation");

		const label = seam.querySelector("span:not([aria-hidden])") as HTMLElement;
		const row = seam.getBoundingClientRect();
		const text = label.getBoundingClientRect();

		await expect(text.left).toBeGreaterThanOrEqual(row.left);
		await expect(text.right).toBeLessThanOrEqual(row.right);
		await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth + 1);
	},
};

type StableRowMessage = {
	id: string;
	author: string;
	name: string;
	text: string;
	timestamp: Date;
	image?: MediaItem;
};

const STABLE_ROW_IMAGE = fixtureImage(0, 1600, 1000);

const stableRowMessage = (
	id: string,
	minute: number,
	text: string,
	image?: MediaItem,
): StableRowMessage => {
	return {
		id,
		author: "did:plc:lou",
		name: "Lou",
		text,
		timestamp: new Date(2026, 9, 7, 11, minute),
		image,
	};
};

const stableRowRebuilds = new Map<string, number>();

export const AppendKeepsRowContent: Story = {
	render: () => {
		const [messages, setMessages] = createSignal<StableRowMessage[]>([
			stableRowMessage("s1", 0, "Morning, the herons are back."),
			stableRowMessage("s2", 1, "Here they are.", STABLE_ROW_IMAGE),
		]);

		stableRowRebuilds.clear();

		return (
			<div class="flex h-dvh flex-col bg-background text-foreground">
				<Button
					variant="secondary"
					onClick={() =>
						setMessages((list) => [
							...list,
							stableRowMessage(
								`s${list.length + 1}`,
								list.length,
								"Two of them this time.",
							),
						])
					}
				>
					Send message
				</Button>
				<MessageList
					label="Messages in general"
					messages={messages()}
					getKey={(message) => message.id}
					now={DIVIDER_NOW}
					locale="en-GB"
				>
					{(entry) => {
						const message = () => {
							return entry().message;
						};

						const media = createMemo(() => {
							const value = message();

							stableRowRebuilds.set(
								value.id,
								(stableRowRebuilds.get(value.id) ?? 0) + 1,
							);

							return value.image ? [value.image] : [];
						});

						return (
							<MessageRow
								author={{ name: message().name }}
								timestamp={message().timestamp}
								now={DIVIDER_NOW}
								locale="en-GB"
								continuation={entry().continuation}
								attachments={
									media().length > 0 ? <MediaGrid items={media()} /> : undefined
								}
							>
								{message().text}
							</MessageRow>
						);
					}}
				</MessageList>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const imageRow = () => {
			return canvasElement.querySelector(
				"[data-message-key='s2']",
			) as HTMLElement;
		};

		await waitFor(() =>
			expect(imageRow().querySelector("img")?.className).toContain(
				"opacity-100",
			),
		);

		const image = imageRow().querySelector("img");

		await userEvent.click(canvas.getByRole("button", { name: "Send message" }));

		await waitFor(() =>
			expect(
				canvasElement.querySelector("[data-message-key='s3']"),
			).toHaveAttribute("data-continuation"),
		);

		await frames(2);
		await expect(imageRow().querySelector("img")).toBe(image);
		await expect(imageRow().querySelector("[data-skeleton]")).toBeNull();
		await expect(stableRowRebuilds.get("s2")).toBe(1);
	},
};

export const JumpWaitsForOlderPage: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={(handle) => (
					<Button
						variant="secondary"
						onClick={() => {
							handle()?.jumpTo("m9820");
							channel.loadOlder();
						}}
					>
						Jump to an unloaded reply
					</Button>
				)}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await expect(
			canvasElement.querySelector("[data-message-key='m9820']"),
		).toBeNull();

		await userEvent.click(
			canvas.getByRole("button", { name: "Jump to an unloaded reply" }),
		);

		await waitFor(
			() => {
				const target = canvasElement.querySelector(
					"[data-message-key='m9820']",
				) as HTMLElement;

				expect(target).not.toBeNull();
				expect(inView(target, scroller)).toBe(true);
				expect(target).toHaveAttribute("data-highlight", "jumped");
			},
			{ timeout: 3000 },
		);
	},
};

export const ReachingStartKeepsPosition: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(260, { images: false }),
			page: 200,
		});

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const root = canvasElement.querySelector(
			"[data-story-root]",
		) as HTMLElement;

		const scroller = scrollerOf(canvasElement);
		const feed = canvasElement.querySelector("[role='feed']") as HTMLElement;

		await scrollTo(scroller, feed.offsetTop + 120);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const before = topWithin(anchor, scroller);

		await waitFor(() => expect(root.dataset.loaded).toBe("260"), {
			timeout: 3000,
		});

		await frames(4);

		await expect(
			canvasElement.querySelector("[data-message-list-skeleton='top']"),
		).toBeNull();

		await expect(
			within(canvasElement).getByText("This is the start of #general."),
		).toBeInTheDocument();

		await expect(anchor.isConnected).toBe(true);

		await expect(Math.abs(topWithin(anchor, scroller) - before)).toBeLessThan(
			1,
		);
	},
};

const pillOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-message-list-jump]",
	) as HTMLElement;
};

export const JumpCardMotion: Story = {
	render: () => {
		const channel = createChannel();

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const jump = pillOf(canvasElement);
		const root = document.documentElement;

		await step("Hidden pills exit blurred and shifted", async () => {
			await waitFor(() => {
				expect(getComputedStyle(jump).transitionDuration).toBe("0.15s");
				expect(getComputedStyle(jump).filter).toBe("blur(4px)");
			});

			await expect(getComputedStyle(jump).opacity).toBe("0");
		});

		await step("Reduced motion drops the transition", async () => {
			const previous = root.dataset.reducedMotion;

			root.dataset.reducedMotion = "true";

			try {
				await expect(getComputedStyle(jump).transitionProperty).toBe("none");
			} finally {
				if (previous === undefined) delete root.dataset.reducedMotion;
				else root.dataset.reducedMotion = previous;
			}
		});
	},
};

export const AnnouncesWhilePinned: Story = {
	render: () => {
		const channel = createChannel({
			source: createListMessages(200, { images: false }),
		});

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={() => (
					<>
						<Button variant="secondary" onClick={() => channel.receive(1)}>
							Receive message
						</Button>
						<Button variant="secondary" onClick={() => channel.receive(0)}>
							Send message
						</Button>
					</>
				)}
				listProps={{
					isOwnMessage: (message) => message.author === "did:plc:lou",
					getAuthorName: (message) => message.name,
				}}
			/>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const status = canvasElement.querySelector(
			"[data-message-list-announcer]",
		) as HTMLElement;

		await expect(status).toHaveAttribute("role", "status");

		const receive = canvas.getByRole("button", { name: "Receive message" });
		const send = canvas.getByRole("button", { name: "Send message" });

		await step("Announces the first arrival right away", async () => {
			await userEvent.click(receive);

			await waitFor(() =>
				expect(status).toHaveTextContent("New message from Kris"),
			);
		});

		await step("Batches arrivals inside the throttle window", async () => {
			await userEvent.click(receive);
			await userEvent.click(send);
			await userEvent.click(receive);
			await sleep(400);
			await expect(status).toHaveTextContent("New message from Kris");

			await waitFor(
				() => expect(status).toHaveTextContent("2 new messages from Kris"),
				{ timeout: 4000 },
			);
		});

		await step("Stays quiet for own sends and when scrolled up", async () => {
			await sleep(3200);
			await userEvent.click(send);
			await sleep(300);
			await expect(status).toHaveTextContent("2 new messages from Kris");

			const scroller = scrollerOf(canvasElement);

			await scrollTo(scroller, scroller.scrollTop - 600);
			await userEvent.click(receive);
			await sleep(300);
			await expect(status).toHaveTextContent("2 new messages from Kris");
		});
	},
};

const dividerOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-new-messages]",
	) as HTMLElement;
};

export const OpensAtUnread: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				toolbar={() => receiveButton(channel)}
				listProps={{
					unreadAfter: "m9950",
					getAuthorName: (message) => message.name,
				}}
			/>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await step("The divider sits in the middle of the list", async () => {
			await waitFor(() => {
				const divider = dividerOf(canvasElement);

				expect(divider).not.toBeNull();

				const top = topWithin(divider, scroller);

				expect(top).toBeGreaterThanOrEqual(scroller.clientHeight * 0.35);
				expect(top).toBeLessThanOrEqual(scroller.clientHeight * 0.55);
			});

			await expect(distanceOf(scroller)).toBeGreaterThan(200);

			const first = canvasElement.querySelector(
				"[data-message-key='m9951']",
			) as HTMLElement;

			await expect(first).not.toHaveAttribute("data-highlight");
			await frames(6);

			await expect(jumpCardOf(canvasElement)).not.toHaveAttribute(
				"data-visible",
			);
		});

		await step("Arrivals count on the jump button and stay quiet", async () => {
			const divider = dividerOf(canvasElement);
			const before = topWithin(divider, scroller);

			await userEvent.click(
				canvas.getByRole("button", { name: "Receive message" }),
			);

			await frames(4);

			await expect(
				Math.abs(topWithin(divider, scroller) - before),
			).toBeLessThan(1);

			await waitFor(() =>
				expect(
					canvas.getByRole("button", { name: "Jump to bottom" }),
				).toHaveAccessibleDescription("1 new message"),
			);

			const status = canvasElement.querySelector(
				"[data-message-list-announcer]",
			) as HTMLElement;

			await expect(status).toHaveTextContent("");
		});

		await step("Jumping reaches the bottom and pins", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Jump to bottom" }),
			);

			await waitFor(() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1), {
				timeout: 3000,
			});

			await userEvent.click(
				canvas.getByRole("button", { name: "Receive message" }),
			);

			await waitFor(() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1));
		});
	},
};

export const OpensAtUnloadedUnread: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				listProps={{ unreadAfter: "m9820" }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		const root = canvasElement.querySelector(
			"[data-story-root]",
		) as HTMLElement;

		await waitFor(() => expect(root.dataset.loaded).toBe("220"), {
			timeout: 3000,
		});

		await waitFor(
			() => {
				const divider = dividerOf(canvasElement);

				expect(divider).not.toBeNull();

				const item = divider.closest("[data-message-list-item]") as HTMLElement;

				expect(item.querySelector("[data-message-key='m9821']")).not.toBeNull();

				const top = topWithin(divider, scroller);

				expect(top).toBeGreaterThanOrEqual(scroller.clientHeight * 0.35);
				expect(top).toBeLessThanOrEqual(scroller.clientHeight * 0.55);
			},
			{ timeout: 3000 },
		);
	},
};

export const OpensPinnedWithoutUnread: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				listProps={{ unreadAfter: "m9999" }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);
		await expect(dividerOf(canvasElement)).toBeNull();
		await expect(distanceOf(scrollerOf(canvasElement))).toBeLessThanOrEqual(1);
		await expect(pillOf(canvasElement)).not.toHaveAttribute("data-visible");
	},
};

const JumpCardScenario = (props: { platform: "desktop" | "mobile" }) => {
	const channel = createChannel();
	const [inset, setInset] = createSignal(0);
	const [jumps, setJumps] = createSignal(0);
	let handle: MessageListHandle | undefined;
	const mobile = props.platform === "mobile";

	return (
		<div
			data-jump-scenario=""
			class="flex flex-col bg-background"
			style={{ height: mobile ? "874px" : "760px" }}
		>
			<div class="flex flex-wrap gap-2 p-2">
				<Button variant="secondary" onClick={() => channel.receive()}>
					Receive message
				</Button>
				<Button
					variant="secondary"
					onClick={() => {
						channel.openAround(5000);
						handle?.jumpTo("m5000");
					}}
				>
					Open history
				</Button>
				<Show when={mobile}>
					<Button variant="secondary" onClick={() => setInset(320)}>
						Open keyboard
					</Button>
				</Show>
				<output data-jump-count="" class="self-center text-sm">
					{jumps()}
				</output>
			</div>
			<div
				class="flex min-h-0 flex-col"
				style={{ height: `calc(100% - 52px - ${inset()}px)` }}
			>
				<ChannelView
					channel={channel}
					platform={props.platform}
					height="100%"
					listProps={{
						ref: (value) => {
							handle = value;
						},
						onJump: () => setJumps((count) => count + 1),
						bottomInset: mobile ? COMPOSER_TYPING_INSET : undefined,
						jumpLift: mobile ? COMPOSER_TYPING_INSET - 4 : undefined,
					}}
					footer={
						<Show when={mobile}>
							<Composer platform="mobile" channelName="general" safeBottom />
						</Show>
					}
				/>
			</div>
		</div>
	);
};

const jumpCountOf = (canvas: HTMLElement) => {
	return canvas.querySelector("[data-jump-count]")?.textContent;
};

const jumpCardOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-message-list-jump]",
	) as HTMLElement;
};

const jumpCardButton = (canvas: HTMLElement) => {
	return within(jumpCardOf(canvas)).getByRole("button");
};

const expectMobileJumpCardInsets = async (canvas: HTMLElement) => {
	const list = scrollerOf(canvas).getBoundingClientRect();

	const card = jumpCardOf(canvas).querySelector(
		"[data-jump-card]",
	) as HTMLElement;

	const composer = canvas.querySelector("[data-composer-box]") as HTMLElement;
	const surface = card.getBoundingClientRect();
	const box = composer.getBoundingClientRect();
	const left = surface.left - list.left;
	const right = list.right - surface.right;
	const gap = box.top - surface.bottom;

	await expect(left).toBeGreaterThan(0);
	await expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
	await expect(Math.abs(left - gap)).toBeLessThanOrEqual(1);
	await expect(Math.abs(surface.left - box.left)).toBeLessThanOrEqual(1);
	await expect(Math.abs(surface.width - box.width)).toBeLessThanOrEqual(1);

	const status = card.querySelector("p") as HTMLElement;

	for (const element of [status, ...status.querySelectorAll("*")]) {
		await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);

		await expect(element.scrollHeight).toBeLessThanOrEqual(
			element.clientHeight,
		);
	}

	await expect(status.textContent).not.toMatch(/\.\.\.|\u2026/);
	await expect(status.getClientRects()[0]?.height ?? 0).toBeGreaterThan(0);

	await expectNoLayoutIssues(
		canvas.querySelector("[data-jump-scenario]") as HTMLElement,
	);
};

const expectJumpCardGeometry = async (
	canvas: HTMLElement,
	platform: "desktop" | "mobile",
) => {
	const mobile = platform === "mobile";
	const minimumTarget = mobile ? 44 : 32;
	const list = scrollerOf(canvas).getBoundingClientRect();

	const card = jumpCardOf(canvas).querySelector(
		"[data-jump-card]",
	) as HTMLElement;

	const surface = card.getBoundingClientRect();

	await expect(surface.top).toBeGreaterThanOrEqual(list.top);

	if (mobile) {
		await expectMobileJumpCardInsets(canvas);
	} else {
		const left = surface.left - list.left;
		const right = list.right - surface.right;

		const content = Array.from(card.children).reduce(
			(total, child) => total + child.getBoundingClientRect().width,
			0,
		);

		await expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
		await expect(left).toBeGreaterThanOrEqual(16);
		await expect(surface.width).toBeLessThanOrEqual(448);
		await expect(Math.round(list.bottom - surface.bottom)).toBe(8);
		await expect(surface.width).toBeLessThan(content + 48);
		await expect(surface.width).toBeLessThan(list.width - 32);
	}

	const text = card.querySelector("p") as HTMLElement;

	await expect(text).not.toHaveAttribute("title");
	await expect(text.getBoundingClientRect().width).toBeGreaterThan(40);

	const button = jumpCardButton(canvas);
	const box = button.getBoundingClientRect();

	await expect(box.height).toBeGreaterThanOrEqual(minimumTarget);
	await expect(box.width).toBeGreaterThanOrEqual(minimumTarget);

	const radius = Number.parseFloat(getComputedStyle(card).borderTopLeftRadius);
	const inner = Number.parseFloat(getComputedStyle(button).borderTopLeftRadius);
	const padding = Number.parseFloat(getComputedStyle(card).paddingTop);

	await expect(radius).toBe(inner + padding);
	await expect(radius).toBe(mobile ? 16 : 12);
};

const scrollToDistance = (scroller: HTMLElement, distance: number) => {
	return waitFor(
		async () => {
			await scrollTo(
				scroller,
				scroller.scrollHeight - scroller.clientHeight - distance,
			);

			expect(distanceOf(scroller)).toBeGreaterThan(distance - 2);
		},
		{ timeout: 3000 },
	);
};

const waitJumpCard = (canvas: HTMLElement, mode: string) => {
	return waitFor(
		() => {
			const control = jumpCardOf(canvas);

			expect(control).toHaveAttribute("data-visible");
			expect(control).toHaveAttribute("data-mode", mode);
			expect(getComputedStyle(control).opacity).toBe("1");
		},
		{ timeout: 3000 },
	);
};

const playJumpCard = (platform: "desktop" | "mobile") => {
	return async ({
		canvasElement,
		step,
	}: {
		canvasElement: HTMLElement;
		step: (name: string, run: () => Promise<void>) => Promise<void> | void;
	}) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const control = jumpCardOf(canvasElement);

		await expect(control).not.toHaveAttribute("data-visible");
		await expect(control).toHaveAttribute("inert");

		await step("Stays hidden four screens up", async () => {
			const target = scroller.clientHeight * (JUMP_SHOW_VIEWPORTS - 1);

			await scrollToDistance(scroller, target);
			await expect(distanceOf(scroller)).toBeGreaterThan(target - 2);
			await frames(6);
			await expect(control).not.toHaveAttribute("data-visible");
		});

		await step("Jump to bottom when scrolled up", async () => {
			await scrollToDistance(
				scroller,
				scroller.clientHeight * (JUMP_SHOW_VIEWPORTS + 0.1),
			);

			await waitJumpCard(canvasElement, "bottom");

			await expect(jumpCardButton(canvasElement)).toHaveAccessibleName(
				"Jump to bottom",
			);

			await expectJumpCardGeometry(canvasElement, platform);
		});

		await step("Stays until close to the bottom", async () => {
			await scrollToDistance(
				scroller,
				scroller.clientHeight * (JUMP_HIDE_VIEWPORTS + 0.5),
			);

			await frames(6);
			await expect(control).toHaveAttribute("data-visible");

			await scrollToDistance(
				scroller,
				scroller.clientHeight * (JUMP_HIDE_VIEWPORTS - 0.2),
			);

			await waitFor(() => expect(control).not.toHaveAttribute("data-visible"), {
				timeout: 3000,
			});

			await scrollToDistance(
				scroller,
				scroller.clientHeight * (JUMP_SHOW_VIEWPORTS + 0.1),
			);

			await waitJumpCard(canvasElement, "bottom");
		});

		if (platform === "mobile") {
			await step("Fits with the keyboard open", async () => {
				await userEvent.click(
					canvas.getByRole("button", { name: "Open keyboard" }),
				);

				await frames(6);
				await waitJumpCard(canvasElement, "bottom");
				await expectJumpCardGeometry(canvasElement, platform);
			});
		}

		await step("Counts new messages", async () => {
			const receive = canvas.getByRole("button", { name: "Receive message" });

			await userEvent.click(receive);
			await userEvent.click(receive);
			await waitJumpCard(canvasElement, "new");

			await expect(jumpCardButton(canvasElement)).toHaveAccessibleDescription(
				"2 new messages",
			);

			await expectJumpCardGeometry(canvasElement, platform);
		});

		await step("Keyboard Enter jumps to the bottom", async () => {
			const button = jumpCardButton(canvasElement);

			button.focus();
			await expect(document.activeElement).toBe(button);
			await userEvent.keyboard("{Enter}");

			await waitFor(
				() => {
					expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
					expect(control).not.toHaveAttribute("data-visible");
				},
				{ timeout: 3000 },
			);

			await expect(control).toHaveAttribute("inert");
			await expect(jumpCountOf(canvasElement)).toBe("1");
		});

		await step("Jump to present from history", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Open history" }),
			);

			await waitJumpCard(canvasElement, "present");
			await expect(jumpCountOf(canvasElement)).toBe("1");

			const button = jumpCardButton(canvasElement);

			await expect(button).toHaveAccessibleName("Jump to present");

			await expect(button).toHaveAccessibleDescription(
				"Viewing older messages",
			);

			await expectJumpCardGeometry(canvasElement, platform);
			await userEvent.click(button);

			await waitFor(
				() => {
					const last = canvasElement.querySelector(
						"[data-message-key='live2']",
					) as HTMLElement;

					expect(last).not.toBeNull();
					expect(inView(last, scroller)).toBe(true);
					expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
				},
				{ timeout: 8000 },
			);

			await expect(jumpCountOf(canvasElement)).toBe("2");
		});
	};
};

export const JumpCardDesktop: Story = {
	render: () => <JumpCardScenario platform="desktop" />,
	play: playJumpCard("desktop"),
};

export const JumpCardMobile: Story = {
	parameters: iphone,
	render: () => <JumpCardScenario platform="mobile" />,
	play: playJumpCard("mobile"),
};

export const JumpCardMobileSmall: Story = {
	parameters: { viewport: { defaultViewport: "android" } },
	render: () => <JumpCardScenario platform="mobile" />,
	play: playJumpCard("mobile"),
};

export const JumpToPresentDuringHistoryJump: Story = {
	render: () => <JumpCardScenario platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const receive = canvas.getByRole("button", { name: "Receive message" });

		await userEvent.click(receive);
		await userEvent.click(receive);

		await waitFor(
			() => {
				const last = canvasElement.querySelector("[data-message-key='live2']");

				expect(last).not.toBeNull();
				expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
			},
			{ timeout: 3000 },
		);

		await userEvent.click(canvas.getByRole("button", { name: "Open history" }));
		jumpCardButton(canvasElement).click();

		await waitFor(
			() => {
				const last = canvasElement.querySelector(
					"[data-message-key='live2']",
				) as HTMLElement;

				expect(last).not.toBeNull();
				expect(inView(last, scroller)).toBe(true);
				expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
			},
			{ timeout: 3000 },
		);

		await sleep(1000);
		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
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
