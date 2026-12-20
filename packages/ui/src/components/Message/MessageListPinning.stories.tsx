import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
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
	sleep,
} from "./message-list-story-dom";
import {
	ChannelView,
	createChannel,
	receiveButton,
} from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Pinning",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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
