import { expect, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { createListMessages } from "./message-list-fixtures";
import {
	articlesOf,
	distanceOf,
	frames,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
	topWithin,
	visibleArticle,
} from "./message-list-story-dom";
import { ChannelView, createChannel } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Anchoring",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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
