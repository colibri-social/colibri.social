import { createSignal, type JSX, Show } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectFocusRingVisible } from "../../foundations/focus-ring-test";
import { GifGlyph } from "../../icons/animated/brand";
import { IconButton } from "../IconButton/IconButton";
import { createStoryClip } from "../Media/story-clip";
import { createFakeGifSource, fixtureGifs } from "./fixtures";
import { type Gif, GifPicker, type GifPickerProps } from "./GifPicker";
import { GifPickerPopover } from "./GifPickerPopover";

const meta = {
	title: "Pickers/GIF picker",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const iphone = { viewport: { defaultViewport: "iphone" } };
const onPick = fn();

const Surface = (props: { children: JSX.Element; wide?: boolean }) => {
	return (
		<div
			class={
				props.wide
					? "w-full max-w-[402px] bg-popover p-4"
					: "w-[352px] rounded-surface border border-border bg-popover p-2"
			}
		>
			{props.children}
		</div>
	);
};

const WithFavorites = (
	props: Omit<GifPickerProps, "onPick" | "favorites" | "onToggleFavorite"> & {
		initialFavorites?: Gif[];
	},
) => {
	const [favorites, setFavorites] = createSignal<Gif[]>(
		props.initialFavorites ?? [],
	);

	return (
		<GifPicker
			{...props}
			onPick={onPick}
			favorites={favorites()}
			onToggleFavorite={(gif, favorite) =>
				setFavorites((list) =>
					favorite
						? [gif, ...list]
						: list.filter((item) => item.url !== gif.url),
				)
			}
		/>
	);
};

const tiles = (root: HTMLElement) => {
	return Array.from(root.querySelectorAll<HTMLElement>("[data-gif-tile]"));
};

export const Desktop: Story = {
	render: () => {
		const source = createFakeGifSource();

		return (
			<Surface>
				<WithFavorites
					source={source}
					recents={fixtureGifs(3, 40, "recent")}
					attribution="Powered by KLIPY"
				/>
			</Surface>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await step("shows skeletons, then a masonry grid", async () => {
			await waitFor(() =>
				expect(
					canvasElement.querySelector("[data-gif-skeleton]"),
				).not.toBeNull(),
			);

			await canvas.findByRole("button", { name: "Trending GIF 1" });
			await waitFor(() => expect(canvas.getByText("Recent")).toBeVisible());
		});

		await step("loads the next page near the bottom", async () => {
			const scroller = canvasElement.querySelector(
				"[data-gif-scroller]",
			) as HTMLElement;

			scroller.scrollTop = scroller.scrollHeight;

			await canvas.findByRole(
				"button",
				{ name: "Trending GIF 13" },
				{
					timeout: 3000,
				},
			);

			await expect(
				new Set(tiles(canvasElement).map((tile) => tile.dataset.gifTile)).size,
			).toBe(tiles(canvasElement).length);
		});

		await step("favorite with the star", async () => {
			const tile = canvasElement.querySelector(
				"[data-gif-tile='gif-0']",
			) as HTMLElement;

			const star = within(tile).getByRole("button", { name: "Favorite" });

			await userEvent.click(star);
			await expect(star).toHaveAttribute("aria-pressed", "true");
			await expect(onPick).not.toHaveBeenCalled();
			await userEvent.click(canvas.getByRole("radio", { name: "Favorites" }));
			await canvas.findByRole("button", { name: "Trending GIF 1" });
			await expect(tiles(canvasElement)).toHaveLength(1);
		});

		await step("pick", async () => {
			await userEvent.click(
				canvas.getByRole("button", { name: "Trending GIF 1" }),
			);

			await expect(onPick).toHaveBeenCalledWith(
				expect.objectContaining({ id: "gif-0" }),
				expect.anything(),
			);
		});
	},
};

export const RecentsWheelScroll: Story = {
	render: () => (
		<Surface>
			<WithFavorites
				source={createFakeGifSource()}
				recents={fixtureGifs(12, 40, "recent")}
			/>
		</Surface>
	),
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await waitFor(() => expect(canvas.getByText("Recent")).toBeVisible());

		const row = canvasElement.querySelector(
			"[data-gif-recents]",
		) as HTMLElement;

		await expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);

		const wheel = (deltaY: number) => {
			const event = new WheelEvent("wheel", {
				deltaY,
				bubbles: true,
				cancelable: true,
			});

			row.dispatchEvent(event);

			return event;
		};

		await step("the wheel scrolls the row sideways", async () => {
			await expect(wheel(200).defaultPrevented).toBe(true);
			await waitFor(() => expect(row.scrollLeft).toBeGreaterThan(150));
		});

		await step("the wheel passes through at the end", async () => {
			row.scrollLeft = row.scrollWidth;

			await expect(wheel(200).defaultPrevented).toBe(false);
			await expect(wheel(-200).defaultPrevented).toBe(true);
		});
	},
};

export const SearchKeepsLatestResults: Story = {
	render: () => {
		const source = createFakeGifSource({
			searchDelay: (query) => (query === "slow" ? 900 : 50),
			delay: 50,
		});

		return (
			<Surface>
				<WithFavorites source={source} debounce={30} />
			</Surface>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const search = canvas.getByRole("searchbox", { name: "Search GIFs" });

		await userEvent.type(search, "slow");
		await new Promise((resolve) => setTimeout(resolve, 120));

		await expect(
			canvas.queryByRole("radiogroup", { name: "GIF sections" }),
		).not.toBeInTheDocument();

		await userEvent.clear(search);
		await userEvent.type(search, "fast");
		await canvas.findByRole("button", { name: "fast GIF 1" });
		await new Promise((resolve) => setTimeout(resolve, 1000));

		await expect(
			canvas.queryByRole("button", { name: "slow GIF 1" }),
		).not.toBeInTheDocument();

		await userEvent.clear(search);
		await canvas.findByRole("radiogroup", { name: "GIF sections" });
	},
};

export const Categories: Story = {
	render: () => (
		<Surface>
			<WithFavorites source={createFakeGifSource({ delay: 80 })} />
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("radio", { name: "Categories" }));
		await userEvent.click(await canvas.findByRole("button", { name: "dance" }));

		await expect(
			canvas.getByRole("searchbox", { name: "Search GIFs" }),
		).toHaveValue("dance");

		await canvas.findByRole("button", { name: "dance GIF 1" });
	},
};

let onDemandSource = createFakeGifSource();

export const LoadsOnDemand: Story = {
	render: () => {
		onDemandSource = createFakeGifSource({ delay: 40, pageSize: 24 });

		return (
			<Surface>
				<WithFavorites source={onDemandSource} />
			</Surface>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await canvas.findByRole("button", { name: "Trending GIF 1" });
		await expect(onDemandSource.calls).toEqual(["trending:"]);

		const scroller = canvasElement.querySelector(
			"[data-gif-scroller]",
		) as HTMLElement;

		const box = scroller.getBoundingClientRect();

		await waitFor(() => {
			for (const tile of tiles(canvasElement)) {
				const rect = tile.getBoundingClientRect();

				expect(rect.height).toBeGreaterThan(0);

				if (rect.top < box.bottom) {
					expect(tile).toHaveAttribute("data-gif-near");
					expect(tile.querySelector("img")).not.toBeNull();
				}

				if (rect.top > box.bottom + 400) {
					expect(tile).not.toHaveAttribute("data-gif-near");
					expect(tile.querySelector("img")).toBeNull();
				}
			}
		});

		await expect(
			tiles(canvasElement).some(
				(tile) => tile.getBoundingClientRect().top > box.bottom + 400,
			),
		).toBe(true);

		await userEvent.click(canvas.getByRole("radio", { name: "Categories" }));
		await canvas.findByRole("button", { name: "dance" });
		await expect(onDemandSource.calls).toEqual(["trending:", "categories"]);
	},
};

export const Errors: Story = {
	render: () => (
		<Surface>
			<WithFavorites
				source={createFakeGifSource({
					delay: 50,
					fail: { trending: true, categories: true },
				})}
			/>
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await canvas.findByText("Couldn’t load GIFs.");

		await expect(
			canvas.getByRole("button", { name: "Try again" }),
		).toBeVisible();

		await userEvent.click(canvas.getByRole("radio", { name: "Categories" }));
		await canvas.findByText("Couldn’t load categories.");
	},
};

export const MobileLongPress: Story = {
	parameters: iphone,
	render: () => (
		<Surface wide>
			<WithFavorites
				source={createFakeGifSource({ delay: 50 })}
				platform="mobile"
			/>
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const button = await canvas.findByRole("button", {
			name: "Trending GIF 2",
		});

		const tile = button.closest("[data-gif-tile]") as HTMLElement;
		const star = within(tile).getByRole("button", { name: "Favorite" });

		await expect(star.getBoundingClientRect().width).toBeGreaterThanOrEqual(36);

		const rect = button.getBoundingClientRect();

		const init = {
			bubbles: true,
			pointerType: "touch",
			pointerId: 7,
			isPrimary: true,
			clientX: rect.left + 10,
			clientY: rect.top + 10,
		};

		button.dispatchEvent(new PointerEvent("pointerdown", init));
		await new Promise((resolve) => setTimeout(resolve, 500));
		button.dispatchEvent(new PointerEvent("pointerup", init));
		button.click();
		await waitFor(() => expect(star).toHaveAttribute("aria-pressed", "true"));

		await expect(onPick).not.toHaveBeenCalledWith(
			expect.objectContaining({ id: "gif-1" }),
			expect.anything(),
		);
	},
};

const VIDEO_GIF_PAGE = "https://x.com/colibri/status/1";

export const VideoFavorite: Story = {
	render: () => {
		const clip = createStoryClip();

		return (
			<Surface>
				<Show when={clip()}>
					{(loaded) => (
						<WithFavorites
							source={createFakeGifSource()}
							initialFavorites={[
								{
									id: VIDEO_GIF_PAGE,
									url: VIDEO_GIF_PAGE,
									previewUrl: loaded().poster,
									videoUrl: loaded().src,
									mimeType: "video/webm",
									width: 640,
									height: 360,
									title: "Video GIF",
								},
								...fixtureGifs(1, 2, "Saved"),
							]}
						/>
					)}
				</Show>
			</Surface>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			await canvas.findByRole(
				"radio",
				{ name: "Favorites" },
				{ timeout: 5000 },
			),
		);

		const button = await canvas.findByRole("button", { name: "Video GIF" });
		const tile = button.closest("[data-gif-tile]") as HTMLElement;

		await step(
			"plays the video muted and looping over its poster",
			async () => {
				const video = await waitFor(() => {
					const element = tile.querySelector<HTMLVideoElement>(
						"video[data-gif-video]",
					);

					if (!element) throw new Error("video not rendered");

					return element;
				});

				await expect(video.muted).toBe(true);
				await expect(video.loop).toBe(true);
				await expect(video.autoplay).toBe(true);
				await expect(video.poster).not.toBe("");
				await waitFor(() => expect(video.readyState).toBeGreaterThanOrEqual(2));
				await expect(tiles(canvasElement)).toHaveLength(2);
			},
		);

		await step("sends the page link when picked", async () => {
			await userEvent.click(button);

			await expect(onPick).toHaveBeenCalledWith(
				expect.objectContaining({ url: VIDEO_GIF_PAGE }),
				expect.anything(),
			);
		});

		await step("removes the favorite with the star", async () => {
			const star = within(tile).getByRole("button", { name: "Favorite" });

			await expect(star).toHaveAttribute("aria-pressed", "true");
			await userEvent.click(star);
			await waitFor(() => expect(tiles(canvasElement)).toHaveLength(1));
		});
	},
};

export const Popover: Story = {
	render: () => {
		const [open, setOpen] = createSignal(false);

		return (
			<div class="flex min-h-[520px] items-end justify-end p-4">
				<GifPickerPopover
					open={open()}
					onOpenChange={setOpen}
					onPick={onPick}
					source={createFakeGifSource({ delay: 50 })}
					anchor={
						<IconButton
							variant="ghost"
							label="Send a GIF"
							icon={<GifGlyph />}
							onClick={() => setOpen((value) => !value)}
						/>
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Send a GIF",
		});

		await userEvent.click(trigger);

		const dialog = await screen.findByRole("dialog", { name: "GIF picker" });

		await userEvent.click(
			await within(dialog).findByRole("button", { name: "Trending GIF 1" }),
		);

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);

		await waitFor(() => expect(trigger).toHaveFocus());
	},
};

export const FocusRingNotClipped: Story = {
	render: () => (
		<Surface>
			<WithFavorites
				source={createFakeGifSource()}
				attribution="Powered by KLIPY"
			/>
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const tile = await canvas.findByRole(
			"button",
			{ name: "Trending GIF 1" },
			{ timeout: 3000 },
		);

		await expectFocusRingVisible(tile);
	},
};

const pickButtons = (root: HTMLElement) => {
	return Array.from(root.querySelectorAll<HTMLElement>("[data-gif-pick]"));
};

const columnOf = (element: HTMLElement, root: HTMLElement) => {
	const grid = (
		root.querySelector("[data-gif-masonry]") as HTMLElement
	).getBoundingClientRect();

	const box = element.getBoundingClientRect();

	return box.left + box.width / 2 < grid.left + grid.width / 2 ? 0 : 1;
};

export const ReadingOrder: Story = {
	render: () => (
		<Surface>
			<GifPicker
				source={createFakeGifSource()}
				attribution="Powered by KLIPY"
				onPick={fn()}
			/>
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await canvas.findByRole(
			"button",
			{ name: "Trending GIF 6" },
			{ timeout: 3000 },
		);

		const buttons = pickButtons(canvasElement).slice(0, 6);

		buttons[0].focus();

		const visited: HTMLElement[] = [buttons[0]];

		for (let step = 1; step < 6; step++) {
			await userEvent.tab();
			visited.push(document.activeElement as HTMLElement);
		}

		const columns = visited.map((element) => columnOf(element, canvasElement));

		await expect(columns).toEqual([0, 1, 0, 1, 0, 1]);

		const tops = visited.map((element) => element.getBoundingClientRect().top);

		for (let index = 1; index < tops.length; index++) {
			await expect(tops[index]).toBeGreaterThanOrEqual(tops[index - 1] - 1);
		}

		buttons[0].focus();
		await userEvent.keyboard("{ArrowRight}");

		await expect(
			columnOf(document.activeElement as HTMLElement, canvasElement),
		).toBe(1);

		await userEvent.keyboard("{ArrowLeft}");
		await expect(document.activeElement).toBe(buttons[0]);
		await userEvent.keyboard("{ArrowDown}");

		const below = document.activeElement as HTMLElement;

		await expect(columnOf(below, canvasElement)).toBe(0);

		await expect(below.getBoundingClientRect().top).toBeGreaterThan(
			buttons[0].getBoundingClientRect().top,
		);

		await userEvent.keyboard("{ArrowUp}");
		await expect(document.activeElement).toBe(buttons[0]);
	},
};
