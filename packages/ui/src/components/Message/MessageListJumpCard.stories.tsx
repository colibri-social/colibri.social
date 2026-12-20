import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { JUMP_HIDE_VIEWPORTS, JUMP_SHOW_VIEWPORTS } from "./MessageList";
import {
	distanceOf,
	frames,
	inView,
	scrollerOf,
	scrollTo,
	settled,
} from "./message-list-story-dom";
import {
	JumpCardScenario,
	jumpCardButton,
	jumpCardOf,
} from "./message-list-story-jump-kit";
import { iphone } from "./message-list-story-kit";

const meta = {
	title: "Messaging/Message list/Jump card",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const jumpCountOf = (canvas: HTMLElement) => {
	return canvas.querySelector("[data-jump-count]")?.textContent;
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
