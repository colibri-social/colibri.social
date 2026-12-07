import { createSignal } from "solid-js";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { AccessibilitySettings } from "./AccessibilitySettings";
import type { ReduceMotionPreference } from "./types";

const meta = {
	title: "Settings/Accessibility",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const AccessibilityStory = (props: {
	platform?: "mobile" | "desktop";
	haptics?: boolean;
}) => {
	const [motion, setMotion] = createSignal<ReduceMotionPreference>("system");
	const [autoplay, setAutoplay] = createSignal(true);
	const [loops, setLoops] = createSignal<number>();
	const [haptics, setHaptics] = createSignal(true);

	return (
		<div data-story-page="" class="min-h-dvh bg-background p-4 text-foreground">
			<AccessibilitySettings
				platform={props.platform}
				reduceMotion={motion()}
				onReduceMotionChange={setMotion}
				autoplayAnimatedImages={autoplay()}
				animatedImageLoopLimit={loops()}
				onAnimatedImagesChange={(change) => {
					setAutoplay(change.autoplay);

					if (change.autoplay) setLoops(change.loopLimit);
				}}
				haptics={
					props.haptics
						? {
								enabled: haptics(),
								onChange: setHaptics,
							}
						: undefined
				}
			/>
			<output data-testid="motion">{motion()}</output>
			<output data-testid="loops">{loops() ?? "unlimited"}</output>
			<output data-testid="autoplay">{String(autoplay())}</output>
			<output data-testid="haptics">{haptics() ? "on" : "off"}</output>
		</div>
	);
};

const pageRoot = (canvasElement: HTMLElement) => {
	return canvasElement.querySelector("[data-story-page]") as HTMLElement;
};

export const Accessibility: Story = {
	render: () => <AccessibilityStory />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.getByRole("radio", { name: /Match my device/ }),
		).toBeChecked();

		await userEvent.click(canvas.getByText("Reduce motion"));

		await waitFor(() =>
			expect(canvas.getByTestId("motion")).toHaveTextContent("on"),
		);

		await userEvent.click(canvas.getByText("Show all motion"));

		await waitFor(() =>
			expect(canvas.getByTestId("motion")).toHaveTextContent("off"),
		);

		await expect(canvas.queryByText("Haptics")).toBeNull();
		await expectNoLayoutIssues(pageRoot(canvasElement));
	},
};

export const AnimatedImageLoops: Story = {
	parameters: { viewport: { defaultViewport: "desktop" } },
	render: () => <AccessibilityStory platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const trigger = canvas.getByRole("button", {
			name: /Play animated images/,
		});

		await expect(trigger).toHaveTextContent("Keep playing");
		await userEvent.click(trigger);

		await userEvent.click(
			within(await screen.findByRole("listbox")).getByRole("option", {
				name: "Play 3 times",
			}),
		);

		await waitFor(() =>
			expect(canvas.getByTestId("loops")).toHaveTextContent("3"),
		);

		await expect(trigger).toHaveTextContent("Play 3 times");
		await userEvent.click(trigger);

		await userEvent.click(
			within(await screen.findByRole("listbox")).getByRole("option", {
				name: "Don't play automatically",
			}),
		);

		await waitFor(() =>
			expect(canvas.getByTestId("autoplay")).toHaveTextContent("false"),
		);

		await expect(trigger).toHaveTextContent("Don't play automatically");
		await userEvent.click(trigger);

		await userEvent.click(
			within(await screen.findByRole("listbox")).getByRole("option", {
				name: "Play once",
			}),
		);

		await waitFor(() =>
			expect(canvas.getByTestId("autoplay")).toHaveTextContent("true"),
		);

		await expect(canvas.getByTestId("loops")).toHaveTextContent("1");
		await expectNoLayoutIssues(pageRoot(canvasElement));
	},
};

export const Haptics: Story = {
	render: () => <AccessibilityStory haptics />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const toggle = canvas.getByRole("switch", { name: /Haptics/ });

		await expect(canvas.getByText("Feedback")).toBeVisible();
		await expect(toggle).toBeChecked();
		await userEvent.click(toggle);

		await waitFor(() =>
			expect(canvas.getByTestId("haptics")).toHaveTextContent("off"),
		);

		await expect(toggle).not.toBeChecked();
		await expectNoLayoutIssues(pageRoot(canvasElement));
	},
};

export const Mobile: Story = {
	render: () => <AccessibilityStory platform="mobile" haptics />,
	play: async ({ canvasElement }) => {
		await expectNoLayoutIssues(pageRoot(canvasElement));
	},
};
