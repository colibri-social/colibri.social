import { createSignal, onCleanup } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { ScreenShareViewer } from "./ScreenShareViewer";
import { VoiceGrid, type VoiceTileData } from "./VoiceGrid";

const meta = {
	title: "Voice/Screen share viewer",
	parameters: {
		layout: "fullscreen",
		viewport: { defaultViewport: "iphone" },
	},
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const opened = fn();

const screenStream = () => {
	const canvas = document.createElement("canvas");

	canvas.width = 1280;
	canvas.height = 720;

	const context = canvas.getContext("2d");
	let raf = 0;

	const draw = () => {
		if (context) {
			context.fillStyle = "hsl(210 40% 30%)";
			context.fillRect(0, 0, 1280, 720);
			context.fillStyle = "white";
			context.font = "600 64px sans-serif";
			context.fillText("Shared screen", 80, 140);
		}

		raf = requestAnimationFrame(draw);
	};

	draw();

	const stream = canvas.captureStream(10);

	onCleanup(() => {
		cancelAnimationFrame(raf);

		for (const track of stream.getTracks()) track.stop();
	});

	return stream;
};

const ViewerDemo = () => {
	const stream = screenStream();
	const [open, setOpen] = createSignal(false);

	const tiles: VoiceTileData[] = [
		{ id: "did:plc:river", name: "River", kind: "screen", stream },
		{ id: "did:plc:river", name: "River" },
		{ id: "did:plc:juniper", name: "Juniper" },
	];

	return (
		<div class="h-dvh bg-background p-3">
			<VoiceGrid
				tiles={tiles}
				portrait
				onOpenScreen={(tile) => {
					opened(tile.name);
					setOpen(true);
				}}
			/>
			<ScreenShareViewer
				open={open()}
				onOpenChange={setOpen}
				stream={stream}
				name="River"
			/>
		</div>
	);
};

export const TapOpensFullscreen: Story = {
	render: () => <ViewerDemo />,
	play: async ({ canvasElement }) => {
		opened.mockClear();

		const canvas = within(canvasElement);

		const tile = await canvas.findByRole("button", {
			name: "River's screen",
		});

		await userEvent.click(tile);
		await expect(opened).toHaveBeenCalledWith("River");

		const dialog = await screen.findByRole("dialog", {
			name: "River's screen",
		});

		await expectNoLayoutIssues(dialog);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Close" }),
		);

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	},
};

export const EscapeCloses: Story = {
	render: () => <ViewerDemo />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: "River's screen",
			}),
		);

		await screen.findByRole("dialog", { name: "River's screen" });
		await userEvent.keyboard("{Escape}");

		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	},
};

export const TapTogglesChrome: Story = {
	render: () => <ViewerDemo />,
	play: async ({ canvasElement }) => {
		await userEvent.click(
			await within(canvasElement).findByRole("button", {
				name: "River's screen",
			}),
		);

		const dialog = await screen.findByRole("dialog", {
			name: "River's screen",
		});

		const stage = dialog.querySelector<HTMLElement>(
			"[data-screen-share-viewer-stage]",
		) as HTMLElement;

		const chrome = () => {
			return dialog.querySelector("[data-screen-share-viewer-chrome]");
		};

		await userEvent.click(stage);

		await waitFor(() =>
			expect(chrome()?.hasAttribute("data-hidden")).toBe(true),
		);

		await userEvent.click(stage);

		await waitFor(() =>
			expect(chrome()?.hasAttribute("data-hidden")).toBe(false),
		);
	},
};
