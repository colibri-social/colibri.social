import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { Button } from "../Button/Button";
import type { SelectPlatform } from "../Select/Select";
import { type MemberAction, MemberActionDialog } from "./MemberActionDialog";

const meta = {
	title: "Navigation/Member action dialog",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const confirmed = fn();

const Demo = (props: { kind: MemberAction; platform?: SelectPlatform }) => {
	const [open, setOpen] = createSignal(false);

	return (
		<div class="min-h-dvh bg-background p-4">
			<Button variant="secondary" onClick={() => setOpen(true)}>
				Open dialog
			</Button>
			<MemberActionDialog
				open={open()}
				onOpenChange={setOpen}
				kind={props.kind}
				name="Lis"
				platform={props.platform}
				onConfirm={(hideMessages) => {
					confirmed(hideMessages);

					return new Promise((resolve) => setTimeout(resolve, 200));
				}}
			/>
		</div>
	);
};

const openDialog = async (canvasElement: HTMLElement, title: string) => {
	confirmed.mockClear();

	await userEvent.click(
		within(canvasElement).getByRole("button", { name: "Open dialog" }),
	);

	const dialog = await screen.findByRole("dialog", { name: title });

	await waitFor(() => expect(dialog).toBeVisible());

	return dialog;
};

const waitForClosed = (title: string) => {
	return waitFor(
		() => expect(screen.queryByRole("dialog", { name: title })).toBeNull(),
		{ timeout: 3000 },
	);
};

export const Ban: Story = {
	render: () => <Demo kind="ban" platform="desktop" />,
	play: async ({ canvasElement }) => {
		const title = "Ban Lis from this Space?";
		const dialog = await openDialog(canvasElement, title);

		await expectNoLayoutIssues(dialog);

		await expect(
			within(dialog).getByRole("button", { name: /Hide their messages/ }),
		).toHaveTextContent("Don't hide");

		await userEvent.click(within(dialog).getByRole("button", { name: "Ban" }));
		await waitForClosed(title);
		await expect(confirmed).toHaveBeenCalledWith(undefined);
	},
};

export const BanAndHideMessages: Story = {
	render: () => <Demo kind="ban" platform="desktop" />,
	play: async ({ canvasElement }) => {
		const title = "Ban Lis from this Space?";
		const dialog = await openDialog(canvasElement, title);

		await userEvent.click(
			within(dialog).getByRole("button", { name: /Hide their messages/ }),
		);

		const listbox = await screen.findByRole("listbox");

		await expectNoLayoutIssues(listbox);

		await userEvent.click(
			within(listbox).getByRole("option", { name: "From the last 24 hours" }),
		);

		await userEvent.click(within(dialog).getByRole("button", { name: "Ban" }));
		await waitForClosed(title);
		await expect(confirmed).toHaveBeenCalledWith("lastDay");
	},
};

export const BanOnMobile: Story = {
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <Demo kind="ban" platform="mobile" />,
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement, "Ban Lis from this Space?");

		await expectNoLayoutIssues(dialog);
	},
};

export const Kick: Story = {
	render: () => <Demo kind="kick" platform="desktop" />,
	play: async ({ canvasElement }) => {
		const title = "Kick Lis from this Space?";
		const dialog = await openDialog(canvasElement, title);

		await expect(
			within(dialog).queryByRole("button", { name: /Hide their messages/ }),
		).toBeNull();

		await userEvent.click(within(dialog).getByRole("button", { name: "Kick" }));
		await waitForClosed(title);
		await expect(confirmed).toHaveBeenCalledWith(undefined);
	},
};
