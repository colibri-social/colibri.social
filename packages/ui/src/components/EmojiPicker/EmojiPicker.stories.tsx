import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import type { EmojiUsage } from "../../utils/emoji-usage";
import { IconButton } from "../IconButton/IconButton";
import { type EmojiPick, EmojiPicker } from "./EmojiPicker";
import { EmojiPickerPopover } from "./EmojiPickerPopover";
import { fixturePacks, fixtureUsage } from "./fixtures";
import type { SkinTone } from "./skin-tone";

const meta = {
	title: "Pickers/Emoji picker",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const iphone = { viewport: { defaultViewport: "iphone" } };

const onPick = fn();

const describePick = (pick: EmojiPick) => {
	return pick.kind === "unicode" ? pick.emoji : `:${pick.emoji.name}:`;
};

const Surface = (props: { children: import("solid-js").JSX.Element }) => {
	return (
		<div class="w-[396px] rounded-surface border border-border bg-popover p-2">
			{props.children}
		</div>
	);
};

const cellCount = (root: HTMLElement) => {
	return root.querySelectorAll("[data-cell]").length;
};

export const Desktop: Story = {
	render: () => {
		const [tone, setTone] = createSignal<SkinTone>(0);
		const [last, setLast] = createSignal("");

		return (
			<div class="flex flex-col gap-3">
				<Surface>
					<EmojiPicker
						usage={fixtureUsage()}
						packs={fixturePacks}
						skinTone={tone()}
						onSkinToneChange={setTone}
						onPick={(pick, event) => {
							onPick(pick, event);
							setLast(describePick(pick));
						}}
					/>
				</Surface>
				<p class="text-sm text-muted-foreground" data-testid="last-pick">
					Last pick: {last()}
				</p>
			</div>
		);
	},
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);

		await step("renders lazily", async () => {
			await expect(cellCount(canvasElement)).toBeGreaterThan(0);
			await expect(cellCount(canvasElement)).toBeLessThan(400);
		});

		await step("keeps the stored tone in frequently used", async () => {
			const frequent = canvasElement.querySelector(
				"[data-section='frequent']",
			) as HTMLElement;

			await expect(
				frequent.querySelector("[data-emoji-key='👍🏽']"),
			).not.toBeNull();
		});

		await step("shows the pack author as given", async () => {
			await expect(
				canvas.getByText("· by @timtinkers.online"),
			).toBeInTheDocument();
		});

		await step("search and pick with Enter", async () => {
			const search = canvas.getByRole("searchbox", { name: "Search emoji" });

			await expect(search).toHaveAttribute("autocorrect", "off");
			await expect(search).toHaveAttribute("autocapitalize", "off");
			await expect(search).toHaveAttribute("spellcheck", "false");
			await expect(search).toHaveAttribute("writingsuggestions", "false");

			await userEvent.type(search, "salute");

			await waitFor(() =>
				expect(canvasElement.querySelector("[data-cell='0']")).toHaveAttribute(
					"data-emoji-key",
					"🫡",
				),
			);

			await userEvent.keyboard("{Enter}");

			await expect(onPick).toHaveBeenLastCalledWith(
				{ kind: "unicode", emoji: "🫡", shortcode: "salute" },
				expect.anything(),
			);

			await userEvent.clear(search);
		});

		await step("arrow keys move through the grid", async () => {
			const search = canvas.getByRole("searchbox", { name: "Search emoji" });

			search.focus();
			await userEvent.keyboard("{ArrowDown}");
			await expect(document.activeElement).toHaveAttribute("data-cell", "0");
			await userEvent.keyboard("{ArrowRight}");
			await expect(document.activeElement).toHaveAttribute("data-cell", "1");
			await userEvent.keyboard("{ArrowDown}");

			await expect(
				Number(document.activeElement?.getAttribute("data-cell")),
			).toBeGreaterThan(1);

			await userEvent.keyboard("{ArrowUp}");
			await expect(document.activeElement).toHaveAttribute("data-cell", "1");
		});

		await step("custom emoji pick", async () => {
			await userEvent.click(canvas.getByRole("button", { name: ":tux:" }));

			await expect(canvas.getByTestId("last-pick")).toHaveTextContent(
				"Last pick: :tux:",
			);
		});
	},
};

const PARTY_URI = "at://did:plc:lis/blue.moji.collection.item/party";

const frequentPacks = [
	{
		id: "at://did:plc:lis/blue.moji.packs.pack/party",
		name: "Party",
		emojis: [
			{
				id: PARTY_URI,
				name: "party_bird",
				src: fixturePacks[0].emojis[2].src,
			},
		],
	},
];

export const FrequentCustomEmoji: Story = {
	render: () => (
		<Surface>
			<EmojiPicker
				onPick={onPick}
				packs={frequentPacks}
				usage={{
					[PARTY_URI]: { count: 20, lastUsed: Date.now() },
					"at://did:plc:gone/blue.moji.collection.item/gone": {
						count: 30,
						lastUsed: Date.now(),
					},
					"🔥": { count: 5, lastUsed: Date.now() },
				}}
			/>
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const frequent = canvasElement.querySelector(
			"[data-section='frequent']",
		) as HTMLElement;

		const labels = Array.from(
			frequent.querySelectorAll("[data-cell]"),
			(cell) => cell.getAttribute("aria-label"),
		);

		await expect(labels.slice(0, 2)).toEqual([":party_bird:", "fire"]);

		await userEvent.click(
			within(frequent).getByRole("button", { name: ":party_bird:" }),
		);

		await expect(onPick).toHaveBeenLastCalledWith(
			expect.objectContaining({
				kind: "custom",
				emoji: expect.objectContaining({ id: PARTY_URI }),
			}),
			expect.anything(),
		);
	},
};

export const StableOrder: Story = {
	render: () => {
		const [usage, setUsage] = createSignal<Record<string, EmojiUsage>>({
			"🔥": { count: 2, lastUsed: Date.now() },
			"🎉": { count: 1, lastUsed: Date.now() },
		});

		return (
			<Surface>
				<EmojiPicker
					platform="mobile"
					usage={usage()}
					onPick={(pick) => {
						const key = describePick(pick);

						setUsage((current) => ({
							...current,
							[key]: {
								count: (current[key]?.count ?? 0) + 1,
								lastUsed: Date.now(),
							},
						}));
					}}
				/>
			</Surface>
		);
	},
	play: async ({ canvasElement }) => {
		const labels = () => {
			return Array.from(canvasElement.querySelectorAll("[data-cell]"), (cell) =>
				cell.getAttribute("aria-label"),
			);
		};

		const spamSecond = async () => {
			const before = labels();

			for (let press = 0; press < 3; press++) {
				await userEvent.click(
					canvasElement.querySelector("[data-cell='1']") as HTMLElement,
				);
			}

			await expect(labels()).toEqual(before);
		};

		await expect(labels().slice(0, 2)).toEqual(["fire", "party popper"]);
		await spamSecond();

		await userEvent.type(
			within(canvasElement).getByRole("searchbox", { name: "Search emoji" }),
			"heart",
		);

		await spamSecond();
	},
};

export const CategoryRail: Story = {
	render: () => (
		<Surface>
			<EmojiPicker onPick={onPick} packs={fixturePacks} />
		</Surface>
	),
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);
		const rail = canvas.getByRole("navigation", { name: "Emoji categories" });
		const flags = within(rail).getByRole("button", { name: "Flags" });

		const scroller = canvasElement.querySelector(
			"[data-emoji-scroller]",
		) as HTMLElement;

		await step("the desktop rail sits left of the grid", async () => {
			await expect(rail).toHaveAttribute("data-emoji-rail", "vertical");

			await expect(rail.getBoundingClientRect().right).toBeLessThanOrEqual(
				scroller.getBoundingClientRect().left,
			);
		});

		await step("the rail lines up with the search field", async () => {
			const picker = canvasElement.querySelector(
				"[data-emoji-picker]",
			) as HTMLElement;

			const field = picker.firstElementChild?.firstElementChild as HTMLElement;
			const button = rail.querySelector("button") as HTMLElement;
			const cell = scroller.querySelector("[data-cell]") as HTMLElement;
			const railBox = rail.getBoundingClientRect();
			const buttonBox = button.getBoundingClientRect();
			const border = railBox.right - 1;

			await expect(
				Math.abs(buttonBox.left - field.getBoundingClientRect().left),
			).toBeLessThan(1);

			await expect(
				Math.abs(
					border -
						buttonBox.right -
						(cell.getBoundingClientRect().left - railBox.right),
				),
			).toBeLessThan(1);
		});

		await step("a divider separates packs from unicode groups", async () => {
			const divider = rail.querySelector(":scope > [aria-hidden='true']");

			const smileys = within(rail).getByRole("button", {
				name: "Smileys & Emotion",
			});

			await expect(divider?.nextElementSibling).toBe(smileys);
		});

		const current: string[][] = [];

		const track = () => {
			current.push(
				Array.from(rail.querySelectorAll("[aria-current='true']")).map(
					(button) => button.getAttribute("aria-label") ?? "",
				),
			);
		};

		scroller.addEventListener("scroll", track);
		await userEvent.click(flags);
		await expect(flags).toHaveAttribute("aria-current", "true");

		const section = canvasElement.querySelector(
			"[data-section='flags']",
		) as HTMLElement;

		await waitFor(() =>
			expect(section.querySelector("[data-cell]")).not.toBeNull(),
		);

		await waitFor(() => {
			const max = scroller.scrollHeight - scroller.clientHeight;
			const target = Math.min(section.offsetTop, max);

			expect(Math.abs(scroller.scrollTop - target)).toBeLessThan(2);
		});

		scroller.removeEventListener("scroll", track);

		await expect(current.every((labels) => labels.join() === "Flags")).toBe(
			true,
		);

		await new Promise((resolve) => setTimeout(resolve, 200));

		scroller.scrollTop = 0;

		await waitFor(() =>
			expect(
				within(rail).getByRole("button", { name: "Frequently used" }),
			).toHaveAttribute("aria-current", "true"),
		);
	},
};

const manyPacks = Array.from({ length: 16 }, (_, index) => ({
	...fixturePacks[0],
	id: `${fixturePacks[0].id}-${index}`,
	name: `Pack ${index + 1}`,
}));

export const CategoryRailOverflow: Story = {
	render: () => (
		<Surface>
			<EmojiPicker onPick={onPick} packs={manyPacks} platform="mobile" />
		</Surface>
	),
	play: async ({ canvasElement, step }) => {
		const canvas = within(canvasElement);
		const rail = canvas.getByRole("navigation", { name: "Emoji categories" });

		await expect(rail.scrollWidth).toBeGreaterThan(rail.clientWidth);

		await step("wheel scrolls the rail sideways", async () => {
			rail.dispatchEvent(
				new WheelEvent("wheel", {
					deltaY: 200,
					bubbles: true,
					cancelable: true,
				}),
			);

			await expect(rail.scrollLeft).toBeGreaterThan(0);
		});

		await step("the rail follows the visible section", async () => {
			rail.scrollLeft = 0;

			const scroller = canvasElement.querySelector(
				"[data-emoji-scroller]",
			) as HTMLElement;

			scroller.scrollTop = scroller.scrollHeight;

			const last = within(rail).getByRole("button", { name: "Flags" });

			await waitFor(() => {
				const railBox = rail.getBoundingClientRect();
				const box = last.getBoundingClientRect();

				expect(last).toHaveAttribute("aria-current", "true");
				expect(box.right).toBeLessThanOrEqual(railBox.right + 1);
				expect(box.left).toBeGreaterThanOrEqual(railBox.left - 1);
			});
		});
	},
};

export const StickyHeaderFlush: Story = {
	render: () => (
		<Surface>
			<EmojiPicker onPick={onPick} />
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const scroller = canvasElement.querySelector(
			"[data-emoji-scroller]",
		) as HTMLElement;

		const section = canvasElement.querySelector(
			"[data-section='smileys_emotion']",
		) as HTMLElement;

		await waitFor(() =>
			expect(section.querySelector("[data-cell]")).not.toBeNull(),
		);

		scroller.scrollTop = section.offsetTop + 90;

		const header = section.querySelector(
			"[data-section-header]",
		) as HTMLElement;

		await waitFor(() => {
			const viewport = scroller.getBoundingClientRect();
			const top = header.getBoundingClientRect().top;

			expect(Math.abs(top - viewport.top)).toBeLessThan(0.5);
		});

		const viewport = scroller.getBoundingClientRect();
		const headerBox = header.getBoundingClientRect();

		for (const y of [
			viewport.top + 0.5,
			viewport.top + 2,
			headerBox.bottom - 1,
		]) {
			const hit = document.elementFromPoint(
				viewport.left + viewport.width / 2,
				y,
			);

			await expect(header.contains(hit)).toBe(true);
		}

		await expect(getComputedStyle(header).backgroundColor).not.toBe(
			"rgba(0, 0, 0, 0)",
		);
	},
};

export const PreviewFooterCoversGrid: Story = {
	render: () => (
		<Surface>
			<EmojiPicker onPick={onPick} packs={fixturePacks} />
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const footer = canvasElement.querySelector(
			"[data-emoji-preview]",
		) as HTMLElement;

		const cell = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>("[data-cell]");

			expect(found).not.toBeNull();

			return found as HTMLElement;
		});

		await userEvent.hover(cell);

		const box = footer.getBoundingClientRect();

		for (const y of [box.top + 0.5, box.top + 4, box.bottom - 1]) {
			const hit = document.elementFromPoint(box.left + 20, y);

			await expect(footer.contains(hit)).toBe(true);
		}

		await expect(getComputedStyle(footer).backgroundColor).not.toBe(
			"rgba(0, 0, 0, 0)",
		);

		const glyph = footer.firstElementChild as HTMLElement;
		const glyphBox = glyph.getBoundingClientRect();

		await expect(glyphBox.top - box.top).toBeGreaterThanOrEqual(8);
		await expect(box.bottom - glyphBox.bottom).toBeGreaterThanOrEqual(8);
	},
};

const onToneChange = fn();

export const SkinTones: Story = {
	render: () => {
		const [tone, setTone] = createSignal<SkinTone>(0);

		return (
			<Surface>
				<EmojiPicker
					onPick={onPick}
					skinTone={tone()}
					onSkinToneChange={(next) => {
						onToneChange(next);
						setTone(next);
					}}
				/>
			</Surface>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(
			canvas.getByRole("button", { name: "Skin tone: Default" }),
		);

		const dark = await canvas.findByRole("button", { name: "Dark" });

		await waitFor(() =>
			expect(canvas.getByRole("button", { name: "Default" })).toHaveFocus(),
		);

		await userEvent.keyboard("{ArrowLeft}");
		await expect(dark).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(onToneChange).toHaveBeenLastCalledWith(5);

		await expect(
			canvas.getByRole("button", { name: "Skin tone: Dark" }),
		).toHaveFocus();

		await userEvent.type(
			canvas.getByRole("searchbox", { name: "Search emoji" }),
			"thumbs up",
		);

		await waitFor(() =>
			expect(canvasElement.querySelector("[data-cell='0']")).toHaveAttribute(
				"data-emoji-key",
				"👍🏿",
			),
		);
	},
};

export const NoResults: Story = {
	render: () => (
		<Surface>
			<EmojiPicker onPick={onPick} />
		</Surface>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.type(
			canvas.getByRole("searchbox", { name: "Search emoji" }),
			"zzqqxx",
		);

		await expect(await canvas.findByRole("status")).toHaveTextContent(
			"No emoji found",
		);

		const rail = canvas.getByRole("navigation", { name: "Emoji categories" });

		await userEvent.click(within(rail).getByRole("button", { name: "Flags" }));

		await expect(
			canvas.getByRole("searchbox", { name: "Search emoji" }),
		).toHaveValue("");

		await waitFor(() =>
			expect(
				canvasElement.querySelector("[data-section='flags'] [data-cell]"),
			).not.toBeNull(),
		);
	},
};

export const Popover: Story = {
	render: () => {
		const [open, setOpen] = createSignal(false);

		return (
			<div class="flex min-h-[520px] items-end justify-end p-4">
				<EmojiPickerPopover
					open={open()}
					onOpenChange={setOpen}
					onPick={onPick}
					usage={fixtureUsage()}
					anchor={
						<IconButton
							variant="ghost"
							label="Add an emoji"
							icon={<SmileCircleIcon />}
							onClick={() => setOpen((value) => !value)}
						/>
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const trigger = within(canvasElement).getByRole("button", {
			name: "Add an emoji",
		});

		await userEvent.click(trigger);

		const dialog = await screen.findByRole("dialog", { name: "Emoji picker" });

		await waitFor(() =>
			expect(
				within(dialog).getByRole("searchbox", { name: "Search emoji" }),
			).toHaveFocus(),
		);

		const fire = within(dialog).getAllByRole("button", { name: "fire" })[0];

		const user = userEvent.setup();

		await user.keyboard("{Shift>}");
		await user.click(fire);
		await user.keyboard("{/Shift}");
		await expect(screen.getByRole("dialog")).toBeInTheDocument();
		await userEvent.click(fire);

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);

		await waitFor(() => expect(trigger).toHaveFocus());
		await userEvent.click(trigger);
		await screen.findByRole("dialog");
		await userEvent.click(trigger);

		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
	},
};

export const MobileDrawer: Story = {
	parameters: iphone,
	render: () => {
		const [open, setOpen] = createSignal(false);

		return (
			<div class="flex min-h-[600px] items-end p-4">
				<EmojiPickerPopover
					platform="mobile"
					open={open()}
					onOpenChange={setOpen}
					onPick={onPick}
					usage={fixtureUsage()}
					packs={fixturePacks}
					anchor={
						<IconButton
							variant="ghost"
							label="Add an emoji"
							icon={<SmileCircleIcon />}
							onClick={() => setOpen(true)}
						/>
					}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("button", { name: "Add an emoji" }),
		);

		const dialog = await screen.findByRole("dialog", { name: "Emoji picker" });

		await waitFor(() => expect(dialog).toHaveFocus());
		await expect(document.activeElement).not.toHaveAttribute("type", "search");

		await expect(
			dialog.querySelector("[data-emoji-preview]"),
		).not.toBeInTheDocument();

		await waitFor(() =>
			expect(
				dialog
					.querySelector<HTMLElement>("[data-cell]")
					?.getBoundingClientRect().height,
			).toBeGreaterThanOrEqual(44),
		);

		const cell = dialog.querySelector<HTMLElement>("[data-cell]");

		await userEvent.click(cell as HTMLElement);

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 6000 },
		);
	},
};
