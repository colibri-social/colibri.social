import { expect, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Button } from "../Button/Button";
import { MessageList } from "./MessageList";
import { MessageRow } from "./MessageRow";
import {
	createListMessage,
	createListMessages,
	DIVIDER_NOW,
	type ListFixtureMessage,
} from "./message-list-fixtures";
import {
	articlesOf,
	distanceOf,
	scrollerOf,
	scrollTo,
	settled,
	visibleArticle,
} from "./message-list-story-dom";
import {
	ChannelView,
	createChannel,
	FixtureRow,
	iphone,
	receiveButton,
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
