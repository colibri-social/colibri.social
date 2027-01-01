import { batch, createSignal, onCleanup, onMount } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Button } from "../Button/Button";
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

const expectDividerAtTop = (
	canvas: HTMLElement,
	scroller: HTMLElement,
	aboveKey: string,
) => {
	const divider = dividerOf(canvas);

	expect(divider).not.toBeNull();

	const top = topWithin(divider, scroller);

	expect(top).toBeGreaterThanOrEqual(0);
	expect(top).toBeLessThanOrEqual(32);

	const above = canvas.querySelector<HTMLElement>(
		`[data-message-key='${aboveKey}']`,
	);

	if (above) {
		const bottom = topWithin(above, scroller) + above.offsetHeight;

		expect(bottom).toBeLessThanOrEqual(1);
	}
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

		await step("The divider sits at the top of the list", async () => {
			await waitFor(() => {
				expectDividerAtTop(canvasElement, scroller, "m9950");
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

				expectDividerAtTop(canvasElement, scroller, "m9820");
			},
			{ timeout: 3000 },
		);
	},
};

export const OpensAtBottomWhenUnreadFits: Story = {
	render: () => {
		const channel = createChannel();

		return (
			<ChannelView
				channel={channel}
				height="700px"
				listProps={{ unreadAfter: "m9992" }}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);
		const divider = dividerOf(canvasElement);

		await expect(divider).not.toBeNull();
		await expect(topWithin(divider, scroller)).toBeGreaterThanOrEqual(0);

		await expect(topWithin(divider, scroller)).toBeLessThan(
			scroller.clientHeight * 0.4,
		);

		await expect(distanceOf(scroller)).toBeLessThanOrEqual(1);
		await expect(jumpCardOf(canvasElement)).not.toHaveAttribute("data-visible");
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

const BackgroundedChannel = () => {
	const channel = createChannel();
	const [following, setFollowing] = createSignal(true);
	const [unreadAfter, setUnreadAfter] = createSignal<string>();

	const receive = () => {
		return batch(() => {
			if (!following() && !unreadAfter()) {
				setUnreadAfter(channel.messages().at(-1)?.id);
			}

			channel.receive();
		});
	};

	return (
		<ChannelView
			channel={channel}
			height="700px"
			toolbar={() => (
				<>
					<Button variant="secondary" onClick={() => setFollowing(false)}>
						Leave
					</Button>
					<Button variant="secondary" onClick={() => setFollowing(true)}>
						Return
					</Button>
					<Button variant="secondary" onClick={receive}>
						Receive message
					</Button>
				</>
			)}
			listProps={{
				get following() {
					return following();
				},
				get unreadAfter() {
					return unreadAfter();
				},
			}}
		/>
	);
};

const receiveWhileAway = async (canvasElement: HTMLElement, count: number) => {
	const canvas = within(canvasElement);

	await settled(canvasElement);
	await userEvent.click(canvas.getByRole("button", { name: "Leave" }));

	for (let index = 0; index < count; index++) {
		await userEvent.click(
			canvas.getByRole("button", { name: "Receive message" }),
		);

		await frames(2);
	}
};

export const StopsAtMarkerWhileAway: Story = {
	render: () => <BackgroundedChannel />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await receiveWhileAway(canvasElement, 30);

		const scroller = scrollerOf(canvasElement);

		await waitFor(() => expectDividerAtTop(canvasElement, scroller, "m9999"));
		await expect(distanceOf(scroller)).toBeGreaterThan(80);
		await userEvent.click(canvas.getByRole("button", { name: "Return" }));
		await frames(30);
		expectDividerAtTop(canvasElement, scroller, "m9999");
	},
};

export const FollowsWhileMissedMessagesFit: Story = {
	render: () => <BackgroundedChannel />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await receiveWhileAway(canvasElement, 2);

		const scroller = scrollerOf(canvasElement);

		await waitFor(() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1));
		await expect(dividerOf(canvasElement)).not.toBeNull();
		await userEvent.click(canvas.getByRole("button", { name: "Return" }));
		await frames(30);

		await userEvent.click(
			canvas.getByRole("button", { name: "Receive message" }),
		);

		await waitFor(() => expect(distanceOf(scroller)).toBeLessThanOrEqual(1));
	},
};

const LateUnreadChannel = () => {
	const channel = createChannel();
	const [unreadAfter, setUnreadAfter] = createSignal<string>();

	onMount(() => {
		const frame = requestAnimationFrame(() => {
			batch(() => {
				setUnreadAfter(channel.messages().at(-1)?.id);

				for (let index = 0; index < 30; index++) channel.receive();
			});
		});

		onCleanup(() => cancelAnimationFrame(frame));
	});

	return (
		<ChannelView
			channel={channel}
			height="700px"
			listProps={{
				get unreadAfter() {
					return unreadAfter();
				},
			}}
		/>
	);
};

export const OpensAtUnreadThatArrivesLate: Story = {
	render: () => <LateUnreadChannel />,
	play: async ({ canvasElement }) => {
		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		await waitFor(() => expectDividerAtTop(canvasElement, scroller, "m9999"));
		await frames(30);
		expectDividerAtTop(canvasElement, scroller, "m9999");
		await expect(distanceOf(scroller)).toBeGreaterThan(200);
	},
};
