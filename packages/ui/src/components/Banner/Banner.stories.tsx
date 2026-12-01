import { createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { Banner } from "./Banner";
import { storyImages } from "./story-images";

const meta = {
	title: "Surfaces/Banner",
	component: Banner,
	parameters: { viewport: { defaultViewport: "iphone" } },
	decorators: [
		(Story) => (
			<div class="flex flex-col gap-3 bg-background p-4">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Banner>;

export default meta;

type Story = StoryObj<typeof meta>;

const Labeled = (props: {
	label: string;
	children: import("solid-js").JSX.Element;
}) => {
	return (
		<div class="flex flex-col gap-1.5">
			<p class="text-xs font-semibold text-muted-foreground">{props.label}</p>
			<div class="overflow-hidden rounded-surface border border-border">
				{props.children}
			</div>
		</div>
	);
};

export const Image: Story = {
	args: {
		src: storyImages.sunsetBanner(),
		alt: "Sunset banner",
		color: "#11111b",
	},
	play: async ({ canvasElement }) => {
		const banner = canvasElement.querySelector("[data-banner]");

		await expect(banner).toHaveAttribute("data-fill", "image");

		const image = within(canvasElement).getByRole("img", {
			name: "Sunset banner",
		});

		await waitFor(() => expect(image).toHaveClass("opacity-100"));
	},
};

const signedImage = (fill: string, signature: number) => {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="300" height="100" fill="${fill}"/></svg>`;

	return `data:image/svg+xml,${encodeURIComponent(svg)}${encodeURIComponent("<!--")}?exp=${signature}&sig=${signature}${encodeURIComponent("-->")}`;
};

const ResignedBanner = () => {
	const [signature, setSignature] = createSignal(1);
	const [fill, setFill] = createSignal("#8e51ff");

	return (
		<>
			<div class="w-64">
				<Banner
					ratio="space"
					src={signedImage(fill(), signature())}
					tintFrom={signedImage("#0f766e", signature())}
					alt="Signed banner"
				/>
			</div>
			<button type="button" onClick={() => setSignature((value) => value + 1)}>
				Re-sign
			</button>
			<button type="button" onClick={() => setFill("#c2410c")}>
				Replace
			</button>
		</>
	);
};

export const ResignedSourceKeepsImage: Story = {
	render: () => <ResignedBanner />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const banner = () => {
			return canvasElement.querySelector<HTMLElement>("[data-banner]");
		};

		const image = () => {
			return canvasElement.querySelector<HTMLImageElement>("[data-banner] img");
		};

		const layer = () => {
			return canvasElement.querySelector("[data-banner-layer]");
		};

		await waitFor(() => expect(image()).toHaveClass("opacity-100"));
		await waitFor(() => expect(layer()).not.toBeNull());

		const first = image();
		const firstLayer = layer();

		await userEvent.click(canvas.getByRole("button", { name: "Re-sign" }));

		await expect(image()).toBe(first);
		await expect(image()).toHaveClass("opacity-100");
		await expect(layer()).toBe(firstLayer);
		await expect(banner()).toHaveAttribute("data-fill", "image");

		await userEvent.click(canvas.getByRole("button", { name: "Replace" }));

		await waitFor(() => expect(image()).not.toBe(first));
		await waitFor(() => expect(image()).toHaveClass("opacity-100"));
		await expect(image()?.getAttribute("src")).toContain("c2410c");

		const box = banner()?.getBoundingClientRect();
		const drawn = image()?.getBoundingClientRect();

		await expect(drawn?.width).toBeCloseTo(box?.width ?? 0, 0);
		await expect(drawn?.height).toBeCloseTo(box?.height ?? 0, 0);
	},
};

export const SavedColorBeatsTint: Story = {
	args: { tintFrom: storyImages.tealIcon(), color: "#11111b" },
	play: async ({ canvasElement }) => {
		const banner = canvasElement.querySelector("[data-banner]");

		await expect(banner).toHaveAttribute("data-fill", "color");
	},
};

export const TintFromIcon: Story = {
	args: { tintFrom: storyImages.tealIcon() },
	play: async ({ canvasElement }) => {
		const banner = canvasElement.querySelector("[data-banner]");

		await waitFor(() => expect(banner).toHaveAttribute("data-fill", "tint"));

		const layer = () => {
			return Array.from(
				canvasElement.querySelectorAll<HTMLElement>("[data-banner-layer]"),
			).at(-1);
		};

		await waitFor(() =>
			expect(layer()?.getAttribute("style") ?? "").toContain("linear-gradient"),
		);
	},
};

export const ThemeColor: Story = {
	args: { color: "#11111b", ratio: "user" },
	play: async ({ canvasElement }) => {
		const banner = canvasElement.querySelector("[data-banner]");

		await expect(banner).toHaveAttribute("data-fill", "color");
	},
};

export const ThemeGradient: Story = {
	args: { color: "linear-gradient(135deg, #8e51ff, #e64980)", ratio: "user" },
};

export const Placeholder: Story = {
	args: {},
	play: async ({ canvasElement }) => {
		const banner = canvasElement.querySelector("[data-banner]");

		await expect(banner).toHaveAttribute("data-fill", "placeholder");
	},
};

export const Ratios: Story = {
	render: () => (
		<>
			<Labeled label="User (3/1)">
				<Banner ratio="user" tintFrom={storyImages.violetIcon()} />
			</Labeled>
			<Labeled label="Space (2/1)">
				<Banner ratio="space" tintFrom={storyImages.amberIcon()} />
			</Labeled>
		</>
	),
	play: async ({ canvasElement }) => {
		const banners =
			canvasElement.querySelectorAll<HTMLElement>("[data-banner]");

		const [user, space] = Array.from(banners).map((banner) =>
			banner.getBoundingClientRect(),
		);

		await expect(Math.round(user.width / user.height)).toBe(3);
		await expect(Math.round(space.width / space.height)).toBe(2);
	},
};
