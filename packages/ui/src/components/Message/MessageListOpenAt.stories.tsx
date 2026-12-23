import { createSignal, Show } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Button } from "../Button/Button";
import type { VirtualAnchor } from "./MessageList";
import { createListMessages } from "./message-list-fixtures";
import {
	distanceOf,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
	topWithin,
	visibleArticle,
} from "./message-list-story-dom";
import { ChannelView, createChannel } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Saved position",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const source = createListMessages(400, { images: false }).map(
	(message, index) =>
		index % 4 === 0
			? {
					...message,
					image: { width: 320, height: 220, delay: 120 + (index % 5) * 40 },
				}
			: message,
);

const ReopenScenario = () => {
	const channel = createChannel({ source, paging: false });
	const [open, setOpen] = createSignal(true);
	let position: VirtualAnchor | undefined;

	return (
		<div class="flex flex-col">
			<div class="flex gap-2 p-2">
				<Button variant="secondary" onClick={() => setOpen((value) => !value)}>
					{open() ? "Leave channel" : "Return to channel"}
				</Button>
			</div>
			<Show when={open()}>
				<ChannelView
					channel={channel}
					height="640px"
					listProps={{
						openAt: () => position,
						onPositionChange: (next) => {
							position = next;
						},
					}}
				/>
			</Show>
		</div>
	);
};

const reopen = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);

	await userEvent.click(canvas.getByRole("button", { name: "Leave channel" }));

	await userEvent.click(
		canvas.getByRole("button", { name: "Return to channel" }),
	);

	await waitFor(() => expect(scrollerOf(canvasElement)).toBeTruthy());
	await settled(canvasElement);
	await sleep(800);
};

export const ReopensAtSavedPosition: Story = {
	render: () => <ReopenScenario />,
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await scrollTo(scroller, scroller.scrollHeight / 2);
		await sleep(800);

		const anchor = visibleArticle(canvasElement) as HTMLElement;
		const key = anchor.dataset.messageKey;
		const before = topWithin(anchor, scroller);

		await reopen(canvasElement);

		const after = canvasElement.querySelector(
			`[data-message-key='${key}']`,
		) as HTMLElement;

		await expect(after).toBeTruthy();

		await expect(
			Math.abs(topWithin(after, scrollerOf(canvasElement)) - before),
		).toBeLessThanOrEqual(1);
	},
};

export const ReopensAtBottom: Story = {
	render: () => <ReopenScenario />,
	play: async ({ canvasElement }) => {
		await settled(canvasElement);
		await sleep(800);
		await reopen(canvasElement);

		await expect(distanceOf(scrollerOf(canvasElement))).toBeLessThanOrEqual(1);
	},
};
