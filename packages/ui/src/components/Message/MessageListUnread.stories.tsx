import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
	distanceOf,
	frames,
	scrollerOf,
	settled,
	topWithin,
} from "./message-list-story-dom";
import { jumpCardOf } from "./message-list-story-jump-kit";
import {
	ChannelView,
	createChannel,
	receiveButton,
} from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Unread",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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
		await expect(jumpCardOf(canvasElement)).not.toHaveAttribute("data-visible");
	},
};
