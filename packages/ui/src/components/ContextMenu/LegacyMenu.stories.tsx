import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { storyImages } from "../Banner/story-images";
import { SpaceRail, SpaceRailItem } from "../SpaceRail/SpaceRail";
import { LegacySpaceContextMenu, LegacySpaceDrawer } from "./LegacyMenu";

const meta = {
	title: "Overlays/Legacy community menu",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const onRemove = fn();
const onSelect = fn();
const MENU = "Night Owls, community options";

const rightClick = (element: Element) => {
	const rect = element.getBoundingClientRect();

	element.dispatchEvent(
		new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			button: 2,
			clientX: rect.left + 24,
			clientY: rect.top + 16,
		}),
	);
};

const railButton = (canvasElement: HTMLElement) => {
	return within(canvasElement).getByRole("button", { name: /^Night Owls/ });
};

const DesktopRail = () => {
	return (
		<div class="flex h-dvh bg-background text-foreground">
			<SpaceRail platform="desktop">
				<LegacySpaceContextMenu
					name="Night Owls"
					class="contents"
					onRemove={onRemove}
				>
					<SpaceRailItem
						name="Night Owls"
						iconSrc={storyImages.tealIcon()}
						locked="waiting"
						onSelect={onSelect}
					/>
				</LegacySpaceContextMenu>
			</SpaceRail>
			<main class="min-w-0 flex-1 bg-popover" />
		</div>
	);
};

export const Desktop: Story = {
	render: () => <DesktopRail />,
	play: async ({ canvasElement }) => {
		onRemove.mockClear();

		const menu = await waitFor(() => {
			if (!screen.queryByRole("menu", { name: MENU })) {
				rightClick(railButton(canvasElement));
			}

			return screen.getByRole("menu", { name: MENU });
		});

		const remove = within(menu).getByRole("menuitem", {
			name: "Remove from sidebar",
		});

		await expect(within(menu).getAllByRole("menuitem")).toHaveLength(1);
		await expect(remove).toHaveAttribute("data-tone", "destructive");
		await expectNoLayoutIssues(menu);
		await userEvent.click(remove);
		await expect(onRemove).toHaveBeenCalledTimes(1);

		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull(), {
			timeout: 3000,
		});
	},
};

const MobileRail = () => {
	const [open, setOpen] = createSignal(false);

	return (
		<div class="flex h-dvh bg-background text-foreground">
			<SpaceRail>
				<SpaceRailItem
					name="Night Owls"
					iconSrc={storyImages.tealIcon()}
					locked="waiting"
					onSelect={onSelect}
					onMenu={() => setOpen(true)}
				/>
			</SpaceRail>
			<LegacySpaceDrawer
				name="Night Owls"
				open={open()}
				onOpenChange={setOpen}
				onRemove={onRemove}
			/>
		</div>
	);
};

export const MobileDrawer: Story = {
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <MobileRail />,
	play: async ({ canvasElement }) => {
		onRemove.mockClear();
		rightClick(railButton(canvasElement));

		const drawer = await screen.findByRole("dialog", { name: "Night Owls" });

		await expect(
			within(drawer)
				.getAllByRole("button")
				.map((button) => button.textContent?.trim()),
		).toEqual(["Remove from sidebar"]);

		await userEvent.click(
			within(drawer).getByRole("button", { name: "Remove from sidebar" }),
		);

		await expect(onRemove).toHaveBeenCalledTimes(1);

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 2000 },
		);
	},
};
