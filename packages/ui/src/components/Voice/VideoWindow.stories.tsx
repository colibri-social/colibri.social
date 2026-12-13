import { createSignal, onCleanup } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { VIDEO_WINDOW_COPY, VideoWindow } from "./VideoWindow";

const meta = {
	title: "Voice/Video window",
	parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const changed = fn();

const screenStream = () => {
	const canvas = document.createElement("canvas");

	canvas.width = 1920;
	canvas.height = 1080;

	const context = canvas.getContext("2d");
	let raf = 0;

	const draw = () => {
		if (context) {
			context.fillStyle = "hsl(210 40% 30%)";
			context.fillRect(0, 0, 1920, 1080);
			context.fillStyle = "white";
			context.font = "600 96px sans-serif";
			context.fillText("Shared screen", 120, 200);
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

const WindowDemo = () => {
	const stream = screenStream();
	const [fullscreen, setFullscreen] = createSignal(false);

	return (
		<div class="h-[540px] w-[960px]">
			<VideoWindow
				stream={stream}
				label="River's screen"
				fullscreen={fullscreen()}
				onFullscreenChange={(next) => {
					changed(next);
					setFullscreen(next);
				}}
			/>
		</div>
	);
};

export const Default: Story = {
	render: () => <WindowDemo />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const region = canvas.getByRole("region", { name: "River's screen" });

		await userEvent.hover(region);

		const enter = canvas.getByRole("button", { name: VIDEO_WINDOW_COPY.enter });

		await waitFor(() => expect(getComputedStyle(enter).opacity).toBe("1"));

		const box = enter.getBoundingClientRect();
		const stage = region.getBoundingClientRect();

		await expect(stage.right - box.right).toBe(12);
		await expect(stage.bottom - box.bottom).toBe(12);
		await expectNoLayoutIssues(canvasElement);

		await userEvent.click(enter);
		await expect(changed).toHaveBeenLastCalledWith(true);

		const exit = canvas.getByRole("button", { name: VIDEO_WINDOW_COPY.exit });

		await expect(exit).toBeTruthy();

		await userEvent.keyboard("{Escape}");
		await expect(changed).toHaveBeenLastCalledWith(false);

		await userEvent.dblClick(region);
		await expect(changed).toHaveBeenLastCalledWith(true);

		await userEvent.dblClick(region);
		await expect(changed).toHaveBeenLastCalledWith(false);
	},
};
