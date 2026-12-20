import { createSignal, For, Show } from "solid-js";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { MessageToolbar } from "../MessageActions/MessageToolbar";
import { MessageRow } from "./MessageRow";
import { frames } from "./message-list-story-dom";

const meta = {
	title: "Messaging/Message list/Toolbar",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Point = { x: number; y: number };

const NOW = new Date(2026, 11, 18, 12, 0);

const ToolbarRow = (props: { index: number }) => {
	const [reactions, setReactions] = createSignal<string[]>([]);
	const [held, setHeld] = createSignal(false);

	return (
		<MessageRow
			data-row-index={props.index}
			author={{ name: props.index % 2 ? "Kris" : "Mara" }}
			timestamp={new Date(NOW.getTime() - (40 - props.index) * 60_000)}
			now={NOW}
			locale="en-GB"
			toolbarOpen={held()}
			toolbar={
				<MessageToolbar
					recentReactions={["🐦", "👀", "🔥"]}
					onReact={(emoji) => setReactions((list) => [...list, emoji])}
					onAddReaction={() => setHeld((open) => !open)}
					onReply={() => undefined}
				/>
			}
			reactions={
				<Show when={reactions().length}>
					<div class="flex gap-1 text-sm">
						<For each={reactions()}>{(emoji) => <span>{emoji}</span>}</For>
					</div>
				</Show>
			}
		>
			Heron sighting number {props.index} by the north pond.
		</MessageRow>
	);
};

const ToolbarList = () => {
	return (
		<div
			data-toolbar-scroller=""
			class="h-[480px] overflow-y-auto bg-background py-6 text-foreground"
		>
			<For each={Array.from({ length: 40 }, (_, index) => index)}>
				{(index) => <ToolbarRow index={index} />}
			</For>
		</div>
	);
};

const rowOf = (canvas: HTMLElement, index: number) => {
	return canvas.querySelector<HTMLElement>(
		`article[data-row-index="${index}"]`,
	) as HTMLElement;
};

const scrollerOf = (canvas: HTMLElement) => {
	return canvas.querySelector<HTMLElement>(
		"[data-toolbar-scroller]",
	) as HTMLElement;
};

const centerOf = (element: Element): Point => {
	const rect = element.getBoundingClientRect();

	return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

const shownToolbarRows = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-toolbar-layer]"),
	)
		.filter((layer) =>
			layer.checkVisibility({
				opacityProperty: true,
				visibilityProperty: true,
			}),
		)
		.map((layer) => layer.closest("article"));
};

const expectOnlyToolbarOn = async (row: HTMLElement) => {
	await waitFor(() => expect(shownToolbarRows()).toEqual([row]));
};

const moveWithoutBoundaryEvents = (row: HTMLElement, point: Point) => {
	const init = {
		clientX: point.x,
		clientY: point.y,
		pointerType: "mouse",
	};

	row.dispatchEvent(
		new PointerEvent("pointermove", { ...init, bubbles: true }),
	);

	row.dispatchEvent(new PointerEvent("pointerenter", init));
};

const scrollUnder = async (
	canvas: HTMLElement,
	row: HTMLElement,
	point: Point,
) => {
	scrollerOf(canvas).scrollTop -= point.y - centerOf(row).y;
	await frames(3);
};

const buttonIn = (row: HTMLElement, label: string) => {
	return row.querySelector<HTMLElement>(
		`[data-toolbar-layer] button[aria-label="${label}"]`,
	) as HTMLElement;
};

const centerRow = async (canvas: HTMLElement) => {
	rowOf(canvas, 10).scrollIntoView({ block: "center" });
	await frames(3);
};

export const HoverMovesToolbar: Story = {
	render: () => <ToolbarList />,
	play: async ({ canvasElement }) => {
		await centerRow(canvasElement);

		const first = rowOf(canvasElement, 10);
		const next = rowOf(canvasElement, 11);

		await userEvent.hover(first);
		await userEvent.hover(next);
		await expectOnlyToolbarOn(next);
	},
};

export const ScrollUnderPointer: Story = {
	render: () => <ToolbarList />,
	play: async ({ canvasElement }) => {
		await centerRow(canvasElement);

		const first = rowOf(canvasElement, 10);
		const next = rowOf(canvasElement, 11);
		const point = centerOf(first);

		moveWithoutBoundaryEvents(first, point);
		await expectOnlyToolbarOn(first);
		await scrollUnder(canvasElement, next, point);
		await expectOnlyToolbarOn(next);
	},
};

export const ScrollAfterReaction: Story = {
	render: () => <ToolbarList />,
	play: async ({ canvasElement }) => {
		await centerRow(canvasElement);

		const first = rowOf(canvasElement, 10);
		const next = rowOf(canvasElement, 11);

		moveWithoutBoundaryEvents(first, centerOf(first));
		await expectOnlyToolbarOn(first);
		buttonIn(first, "React with 🐦").click();
		await waitFor(() => expect(first.textContent).toContain("🐦"));

		const point = centerOf(first);

		moveWithoutBoundaryEvents(first, point);
		await scrollUnder(canvasElement, next, point);
		await expectOnlyToolbarOn(next);
	},
};

export const HeldThroughScroll: Story = {
	render: () => <ToolbarList />,
	play: async ({ canvasElement }) => {
		await centerRow(canvasElement);

		const first = rowOf(canvasElement, 10);
		const next = rowOf(canvasElement, 11);
		const point = centerOf(first);

		moveWithoutBoundaryEvents(first, point);
		await expectOnlyToolbarOn(first);
		buttonIn(first, "Add reaction").click();

		await waitFor(() => {
			expect(
				first
					.querySelector("[data-toolbar-layer]")
					?.getAttribute("data-toolbar-layer"),
			).toBe("row");
		});

		await scrollUnder(canvasElement, next, point);
		moveWithoutBoundaryEvents(next, { x: point.x + 4, y: point.y });
		await frames(3);
		await expectOnlyToolbarOn(first);
	},
};
