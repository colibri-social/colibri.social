import { createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Button } from "../Button/Button";
import {
	JUMP_SHOW_VIEWPORTS,
	MessageList,
	OLDER_PREFETCH_VIEWPORTS,
} from "./MessageList";
import {
	createListMessages,
	type ListFixtureMessage,
} from "./message-list-fixtures";
import {
	distanceOf,
	frames,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
	topWithin,
	visibleArticle,
} from "./message-list-story-dom";
import { jumpCardOf } from "./message-list-story-jump-kit";
import {
	ChannelView,
	createChannel,
	FixtureRow,
	receiveButton,
} from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Scroll",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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
