import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Button } from "../Button/Button";
import { createListMessages } from "./message-list-fixtures";
import {
	distanceOf,
	frames,
	inView,
	scrollerOf,
	scrollTo,
	settled,
	sleep,
} from "./message-list-story-dom";
import {
	JumpCardScenario,
	jumpCardButton,
	jumpCardOf,
} from "./message-list-story-jump-kit";
import { ChannelView, createChannel } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Jumps",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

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

export const JumpWithReducedMotion: Story = {
	render: JumpToMessage.render,
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);
		const root = document.documentElement;
		const previous = root.dataset.reducedMotion;

		root.dataset.reducedMotion = "true";

		try {
			await settled(canvasElement);

			await userEvent.click(
				canvas.getByRole("button", { name: "Jump to message 1234" }),
			);

			const target = await waitFor(
				() => {
					const element = canvasElement.querySelector(
						"[data-message-key='m1234']",
					) as HTMLElement;

					expect(element).not.toBeNull();
					expect(element).toHaveAttribute("data-highlight", "jumped");

					return element;
				},
				{ timeout: 3000 },
			);

			await step("Shows the highlight without an animation", async () => {
				await expect(target.getAnimations()).toHaveLength(0);

				await expect(getComputedStyle(target).backgroundColor).not.toBe(
					"rgba(0, 0, 0, 0)",
				);
			});

			await step("Removes the highlight after the hold", async () => {
				await waitFor(
					() => expect(target).not.toHaveAttribute("data-highlight"),
					{ timeout: 3000 },
				);
			});
		} finally {
			if (previous === undefined) delete root.dataset.reducedMotion;
			else root.dataset.reducedMotion = previous;
		}
	},
};

export const TouchAfterJumpKeepsHighlight: Story = {
	render: JumpToMessage.render,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await settled(canvasElement);

		const scroller = scrollerOf(canvasElement);

		const targetRow = () => {
			return canvasElement.querySelector<HTMLElement>(
				"[data-message-key='m1234']",
			);
		};

		canvas.getByRole("button", { name: "Jump to message 1234" }).click();

		for (let frame = 0; frame < 60; frame++) {
			const row = targetRow();

			if (row && inView(row, scroller)) break;

			await frames(1);
		}

		const target = targetRow() as HTMLElement;

		await expect(inView(target, scroller)).toBe(true);
		await expect(target).not.toHaveAttribute("data-highlight");

		scroller.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
		scroller.dispatchEvent(new TouchEvent("touchend", { bubbles: true }));

		await waitFor(() =>
			expect(target).toHaveAttribute("data-highlight", "jumped"),
		);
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

export const JumpCardMotion: Story = {
	render: () => {
		const channel = createChannel();

		return <ChannelView channel={channel} height="700px" />;
	},
	play: async ({ canvasElement, step }) => {
		await settled(canvasElement);

		const jump = jumpCardOf(canvasElement);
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
