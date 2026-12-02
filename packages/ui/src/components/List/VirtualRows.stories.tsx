import { onCleanup, onMount } from "solid-js";
import { render } from "solid-js/web";
import { expect, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { LiveWindow } from "../../utils/live-window";
import { VirtualRows } from "./VirtualRows";

const meta = {
	title: "Navigation/VirtualRows",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const ROWS = Array.from({ length: 2000 }, (_, index) => `Row ${index + 1}`);

const frames = (count = 2) => {
	return new Promise<void>((resolve) => {
		const step = (left: number) => {
			if (left <= 0) {
				resolve();

				return;
			}

			requestAnimationFrame(() => step(left - 1));
		};

		step(count);
	});
};

const rowsOf = (canvasElement: HTMLElement) => {
	return canvasElement.querySelectorAll("[data-virtual-row-key]");
};

export const MountsBeforeAttach: Story = {
	render: () => {
		let host: HTMLDivElement | undefined;

		onMount(() => {
			const scroller = document.implementation
				.createHTMLDocument()
				.createElement("div");

			scroller.className = "h-[600px] w-72 overflow-y-auto";
			scroller.tabIndex = 0;

			const dispose = render(
				() => (
					<VirtualRows data={ROWS} itemSize={40} keyOf={(row) => row}>
						{(row) => <div class="h-10 px-3 py-2">{row}</div>}
					</VirtualRows>
				),
				scroller,
			);

			void frames(3).then(() => host?.append(scroller));
			onCleanup(dispose);
		});

		return <div ref={host} data-host="" />;
	},
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(rowsOf(canvasElement).length).toBeGreaterThan(0),
		);

		await expect(rowsOf(canvasElement).length).toBeLessThan(ROWS.length);
	},
};

export const LiveWindowWaitsForDocument: Story = {
	render: () => {
		let host: HTMLDivElement | undefined;

		const Probe = () => {
			let element: HTMLDivElement | undefined;

			onMount(() => {
				const view = element?.ownerDocument.defaultView ? "live" : "none";

				host?.setAttribute("data-probe-view", view);
			});

			return <div ref={element} data-probe="" />;
		};

		onMount(() => {
			const container = document.implementation
				.createHTMLDocument()
				.createElement("div");

			const dispose = render(
				() => (
					<LiveWindow>
						<Probe />
					</LiveWindow>
				),
				container,
			);

			void frames(3).then(() => {
				host?.setAttribute(
					"data-probe-before-attach",
					container.querySelector("[data-probe]") ? "mounted" : "waiting",
				);

				host?.append(container);
			});

			onCleanup(dispose);
		});

		return <div ref={host} data-host="" />;
	},
	play: async ({ canvasElement }) => {
		const host = canvasElement.querySelector("[data-host]");

		await waitFor(() =>
			expect(host?.getAttribute("data-probe-view")).toBe("live"),
		);

		await expect(host?.getAttribute("data-probe-before-attach")).toBe(
			"waiting",
		);
	},
};
