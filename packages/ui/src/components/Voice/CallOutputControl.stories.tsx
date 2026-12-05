import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { CallOutputControl, type CallOutputRoute } from "./CallOutputControl";

const meta = {
	title: "Voice/Call output",
	parameters: {
		layout: "centered",
		viewport: { defaultViewport: "iphone" },
	},
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const selected = fn();

const ROUTES: CallOutputRoute[] = [
	{ id: "speaker", kind: "speaker", active: true },
	{ id: "earpiece", kind: "earpiece", active: false },
	{ id: "bt-1", kind: "bluetooth", name: "Pixel Buds Pro", active: false },
];

const OutputDemo = () => {
	const [routes, setRoutes] = createSignal(ROUTES);

	return (
		<CallOutputControl
			routes={routes()}
			onSelect={(id) => {
				selected(id);

				setRoutes((current) =>
					current.map((route) => ({ ...route, active: route.id === id })),
				);
			}}
		/>
	);
};

export const SwitchToEarpiece: Story = {
	render: () => <OutputDemo />,
	play: async ({ canvasElement }) => {
		selected.mockClear();

		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: "Audio output: Speaker" }),
		);

		const sheet = await screen.findByRole("dialog", { name: "Audio output" });

		await expect(within(sheet).getByText("Pixel Buds Pro")).toBeVisible();
		await userEvent.click(within(sheet).getByText("Phone"));
		await expect(selected).toHaveBeenCalledWith("earpiece");

		await expect(
			await canvas.findByRole("button", { name: "Audio output: Phone" }),
		).toBeVisible();
	},
};
