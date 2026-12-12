import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { Button } from "../Button/Button";
import { LinkActionsDrawer } from "./LinkActionsDrawer";

type Args = {
	onOpen: () => void;
	onCopy: () => void;
};

const meta: Meta<Args> = {
	title: "Messaging/Link actions drawer",
	args: { onOpen: fn(), onCopy: fn() },
	parameters: { viewport: { defaultViewport: "iphone" } },
};

export default meta;

type Story = StoryObj<Args>;

const URL_VALUE =
	"https://trails.example.org/routes/2026/autumn-ridge-loop?ref=colibri&utm_source=chat";

const Demo = (props: Args) => {
	const [open, setOpen] = createSignal(false);

	return (
		<div class="min-h-dvh bg-background p-4">
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Hold the link
			</Button>
			<LinkActionsDrawer
				open={open()}
				onOpenChange={setOpen}
				url={URL_VALUE}
				onOpen={props.onOpen}
				onCopy={props.onCopy}
			/>
		</div>
	);
};

const openDrawer = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Hold the link" }),
	);

	const dialog = await screen.findByRole("dialog", { name: "Link options" });

	await waitFor(() => expect(dialog).toBeVisible());
	await new Promise((resolve) => setTimeout(resolve, 400));
	await expectNoLayoutIssues(dialog);

	return dialog;
};

const waitClosed = async () => {
	await waitFor(() =>
		expect(screen.queryByRole("dialog", { name: "Link options" })).toBeNull(),
	);
};

export const Default: Story = {
	render: (args) => <Demo {...args} />,
	play: async ({ canvasElement, args }) => {
		const dialog = await openDrawer(canvasElement);

		const url = dialog.querySelector("[data-link-actions-url]") as HTMLElement;

		await expect(url.textContent).toBe(URL_VALUE);
		await expect(url.scrollWidth).toBeLessThanOrEqual(url.clientWidth + 1);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Copy link" }),
		);

		await expect(args.onCopy).toHaveBeenCalledOnce();
		await waitClosed();

		const reopened = await openDrawer(canvasElement);

		await userEvent.click(
			within(reopened).getByRole("button", { name: "Open link" }),
		);

		await expect(args.onOpen).toHaveBeenCalledOnce();
		await waitClosed();
	},
};
