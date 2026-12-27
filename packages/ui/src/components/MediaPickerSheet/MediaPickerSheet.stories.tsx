import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { createSignal, onCleanup } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { GifGlyph } from "../../icons/animated/brand";
import { Composer } from "../Composer/Composer";
import { fixturePacks, fixtureUsage } from "../EmojiPicker/fixtures";
import { createFakeGifSource } from "../GifPicker/fixtures";
import { IconButton } from "../IconButton/IconButton";
import type { RichEditorHandle } from "../RichEditor/RichEditor";
import { type MediaPickerKind, MediaPickers } from "./MediaPickerSheet";

const meta = {
	title: "Pickers/Media pickers",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const onEmoji = fn();
const onGif = fn();

const Harness = (props: { platform: "mobile" | "desktop" }) => {
	const [open, setOpen] = createSignal<MediaPickerKind | null>(null);
	const [anchor, setAnchor] = createSignal<HTMLElement>();

	const show = (kind: MediaPickerKind) => {
		return (event: MouseEvent) => {
			setAnchor(event.currentTarget as HTMLElement);
			setOpen((current) => (current === kind ? null : kind));
		};
	};

	return (
		<div class="flex min-h-[600px] items-end justify-end gap-1 p-4">
			<IconButton
				variant="ghost"
				label="Send a GIF"
				icon={<GifGlyph />}
				onClick={show("gif")}
			/>
			<IconButton
				variant="ghost"
				label="Add an emoji"
				icon={<SmileCircleIcon />}
				onClick={show("emoji")}
			/>
			<MediaPickers
				platform={props.platform}
				open={open()}
				onOpenChange={setOpen}
				anchorElement={anchor()}
				emoji={{ usage: fixtureUsage(), packs: fixturePacks }}
				gif={{
					source: createFakeGifSource({ delay: 60 }),
					attribution: "Powered by KLIPY",
				}}
				onEmoji={onEmoji}
				onGif={onGif}
			/>
		</div>
	);
};

const PANEL_HEIGHT = 300;

const PanelHarness = () => {
	const [open, setOpen] = createSignal<MediaPickerKind | null>(null);
	let editor: RichEditorHandle | undefined;

	const toggleEmoji = () => {
		if (open()) {
			editor?.focus(null);
			setOpen(null);

			return;
		}

		setOpen("emoji");
		editor?.blur();
	};

	return (
		<div
			class="fixed inset-0 flex flex-col justify-end bg-background"
			style={{ "padding-bottom": `${open() ? PANEL_HEIGHT : 0}px` }}
		>
			<Composer
				platform="mobile"
				channelName="general"
				onEmoji={toggleEmoji}
				emojiPanelOpen={open() !== null}
				editorRef={(handle) => {
					editor = handle;
				}}
			/>
			<MediaPickers
				platform="mobile"
				open={open()}
				onOpenChange={setOpen}
				panelHeight={PANEL_HEIGHT}
				emoji={{
					onBackspace: () => editor?.deleteBackward(),
					usage: fixtureUsage(),
				}}
				gif={{
					source: createFakeGifSource({ delay: 60 }),
					attribution: "Powered by KLIPY",
				}}
				onEmoji={(pick, event) => {
					onEmoji(pick, event);

					if (pick.kind === "unicode") {
						editor?.insertText(pick.emoji, { focus: false });
					}
				}}
				onGif={onGif}
			/>
		</div>
	);
};

const findPanel = () => {
	return screen.findByRole("region", { name: "Emoji and GIF picker" });
};

const panelGone = () => {
	return waitFor(() =>
		expect(
			screen.queryByRole("region", { name: "Emoji and GIF picker" }),
		).not.toBeInTheDocument(),
	);
};

export const MobilePanel: Story = {
	parameters: { layout: "fullscreen", viewport: { defaultViewport: "iphone" } },
	render: () => <PanelHarness />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const editor = canvas.getByRole("textbox", { name: "Message general" });

		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));

		const panel = await findPanel();

		await expectNoLayoutIssues(panel);
		await expect(document.activeElement).not.toHaveAttribute("type", "search");

		await expect(Math.round(panel.getBoundingClientRect().height)).toBe(
			PANEL_HEIGHT,
		);

		await expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(
			document.documentElement.clientHeight,
		);

		await expect(
			canvasElement
				.querySelector("[data-composer-box]")
				?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
		).toBeLessThanOrEqual(panel.getBoundingClientRect().top + 0.5);

		await userEvent.click(
			within(panel).getAllByRole("button", { name: "fire" })[0],
		);

		await expect(onEmoji).toHaveBeenCalledWith(
			expect.objectContaining({ kind: "unicode", emoji: "🔥" }),
			expect.anything(),
		);

		await expect(editor).toHaveTextContent("🔥");

		await userEvent.click(
			within(panel).getByRole("button", { name: "Backspace" }),
		);

		await expect(editor).not.toHaveTextContent("🔥");
		await expect(editor).not.toHaveFocus();
		await expect(await findPanel()).toBe(panel);

		await userEvent.click(
			canvas.getByRole("button", { name: "Show keyboard" }),
		);

		await panelGone();
		await waitFor(() => expect(editor).toHaveFocus());

		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));
		await findPanel();
		await userEvent.click(editor);
		await panelGone();

		await expect(
			canvas.getByRole("button", { name: "Add an emoji" }),
		).toBeInTheDocument();

		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));

		const reopened = await findPanel();

		const search = within(reopened).getByRole("searchbox", {
			name: "Search emoji",
		});

		await userEvent.click(search);
		await waitFor(() => expect(reopened).toHaveAttribute("data-searching"));

		await userEvent.click(
			within(reopened).getByRole("button", { name: "Hide keyboard" }),
		);

		await expect(search).not.toHaveFocus();

		await waitFor(() => expect(reopened).not.toHaveAttribute("data-searching"));

		await userEvent.click(within(reopened).getByRole("tab", { name: "GIFs" }));
		await within(reopened).findByRole("button", { name: "Trending GIF 1" });
		await userEvent.keyboard("{Escape}");
		await panelGone();
	},
};

export const DesktopPopovers: Story = {
	render: () => <Harness platform="desktop" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const emojiButton = canvas.getByRole("button", { name: "Add an emoji" });

		await userEvent.click(emojiButton);

		await screen.findByRole(
			"dialog",
			{ name: "Emoji picker" },
			{ timeout: 3000 },
		);

		await userEvent.click(canvas.getByRole("button", { name: "Send a GIF" }));

		await screen.findByRole(
			"dialog",
			{ name: "GIF picker" },
			{ timeout: 3000 },
		);

		await waitFor(
			() =>
				expect(
					screen.queryByRole("dialog", { name: "Emoji picker" }),
				).not.toBeInTheDocument(),
			{ timeout: 3000 },
		);

		await userEvent.click(canvas.getByRole("button", { name: "Send a GIF" }));

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 3000 },
		);
	},
};

const pointer = (
	target: Element,
	type: "pointerdown" | "pointermove" | "pointerup",
	y: number,
) => {
	target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			pointerId: 1,
			isPrimary: true,
			clientX: 100,
			clientY: y,
		}),
	);
};

const dragHandle = async (handle: Element, from: number, to: number) => {
	const steps = 6;

	pointer(handle, "pointerdown", from);

	for (let step = 1; step <= steps; step++) {
		pointer(handle, "pointermove", from + ((to - from) * step) / steps);
		await new Promise((resolve) => setTimeout(resolve, 16));
	}

	pointer(handle, "pointerup", to);
};

const panelHeight = (panel: HTMLElement) => {
	return Math.round(panel.getBoundingClientRect().height);
};

export const MobilePanelExpand: Story = {
	parameters: { layout: "fullscreen", viewport: { defaultViewport: "iphone" } },
	render: () => <PanelHarness />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));

		const panel = await findPanel();
		const handle = within(panel).getByRole("button", { name: "Expand picker" });
		const top = handle.getBoundingClientRect().top;

		await dragHandle(handle, top + 8, 40);

		await waitFor(() => expect(panel).toHaveAttribute("data-expanded"));

		await waitFor(() =>
			expect(Math.round(panel.getBoundingClientRect().top)).toBe(8),
		);

		await expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(
			document.documentElement.clientHeight,
		);

		await expect(
			document.querySelector("[data-media-picker-scrim]"),
		).toBeInTheDocument();

		await expectNoLayoutIssues(panel);
		handle.focus();
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(panelHeight(panel)).toBe(PANEL_HEIGHT));
		await expect(await findPanel()).toBe(panel);

		await userEvent.click(
			within(panel).getByRole("button", { name: "Expand picker" }),
		);

		await waitFor(() => expect(panel).toHaveAttribute("data-expanded"));

		const scrim = document.querySelector("[data-media-picker-scrim]");

		if (!(scrim instanceof HTMLElement)) throw new Error("no scrim");

		await userEvent.click(scrim, { skipHover: true });
		await waitFor(() => expect(panelHeight(panel)).toBe(PANEL_HEIGHT));

		const scroller = panel.querySelector<HTMLElement>("[data-emoji-scroller]");

		if (!scroller) throw new Error("no emoji scroller");

		const touch = new Touch({
			identifier: 3,
			target: scroller,
			clientX: 100,
			clientY: 700,
		});

		scroller.dispatchEvent(
			new TouchEvent("touchstart", {
				bubbles: true,
				touches: [touch],
				changedTouches: [touch],
			}),
		);

		scroller.scrollTop = 60;
		await new Promise((resolve) => setTimeout(resolve, 100));

		scroller.dispatchEvent(
			new TouchEvent("touchend", {
				bubbles: true,
				touches: [],
				changedTouches: [touch],
			}),
		);

		await new Promise((resolve) => setTimeout(resolve, 100));
		await expect(scroller.scrollTop).toBeGreaterThan(0);
		await expect(panel).not.toHaveAttribute("data-expanded");
		await expect(panelHeight(panel)).toBe(PANEL_HEIGHT);

		scroller.scrollTop = 0;

		const collapsed = within(panel).getByRole("button", {
			name: "Expand picker",
		});

		const handleTop = collapsed.getBoundingClientRect().top;

		await dragHandle(collapsed, handleTop + 8, handleTop + 160);
		await panelGone();
	},
};

const SIDE_COLUMN_WIDTH = 84;

const SideColumnPanelHarness = () => {
	const root = document.documentElement;

	root.dataset.sideColumn = "";
	root.style.setProperty("--safe-area-right", `${SIDE_COLUMN_WIDTH}px`);

	onCleanup(() => {
		delete root.dataset.sideColumn;
		root.style.removeProperty("--safe-area-right");
	});

	return <PanelHarness />;
};

export const MobilePanelSideColumn: Story = {
	name: "Mobile panel beside the side column",
	parameters: { layout: "fullscreen", viewport: { defaultViewport: "iphone" } },
	render: () => <SideColumnPanelHarness />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByRole("button", { name: "Add an emoji" }));

		const panel = await findPanel();
		const style = getComputedStyle(panel);

		await expect(Math.round(panel.getBoundingClientRect().right)).toBe(
			document.documentElement.clientWidth,
		);

		await expect(style.paddingRight).toBe(style.paddingLeft);
		await expectNoLayoutIssues(panel);
	},
};
