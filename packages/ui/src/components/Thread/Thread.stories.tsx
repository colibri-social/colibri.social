import { For, type JSX } from "solid-js";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { inlineBoxAgainstCaps } from "../../foundations/layout-test";
import { NavHeader } from "../Header/NavHeader";
import {
	NewMessagesDivider,
	ThreadCard,
	type ThreadPerson,
	ThreadRow,
} from "./Thread";
import { ThreadCardSkeleton, ThreadRowSkeleton } from "./ThreadSkeletons";

const meta = {
	title: "Messaging/Threads",
	parameters: { viewport: { defaultViewport: "iphone" }, layout: "fullscreen" },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const lou: ThreadPerson = { name: "Lou", color: "#8e51ff" };
const robin: ThreadPerson = { name: "Robin", color: "#4ade80" };
const kris: ThreadPerson = { name: "Kris", color: "#ffd857" };

const lastMessage = {
	...robin,
	text: "Wow such text I definitely typed!",
};

const onOpen = fn();

const ThreadsPage = (props: { children: JSX.Element }) => {
	return (
		<div class="flex min-h-screen flex-col bg-popover text-foreground">
			<NavHeader
				kind="close"
				title="Threads in #general"
				onNavigate={() => {}}
				class="bg-popover"
			/>
			<div class="flex flex-col gap-4 p-4">{props.children}</div>
		</div>
	);
};

export const ThreadsScreen: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name="Kingfisher sightings"
				messageCount={5}
				age="1w"
				lastMessage={lastMessage}
				onOpen={onOpen}
			/>
			<ThreadRow
				name="Crow whispering"
				messageCount={19}
				age="5m"
				typing={[robin, lou]}
				unread
				onOpen={onOpen}
			/>
			<ThreadRow
				name="Moderation notes"
				messageCount={1}
				age="2d"
				lastMessage={{ ...kris, text: "Pinned the new rules, take a look." }}
				private
				mentions={3}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		onOpen.mockClear();

		const canvas = within(canvasElement);
		const typing = canvasElement.querySelector("[data-thread-typing]");

		await expect(typing).not.toBeNull();
		await expect(typing).toHaveTextContent("Robin and Lou are typing...");
		await expect(canvas.getByText("1 message · 2d")).toBeInTheDocument();

		await expect(
			canvas.getByText("19 messages · last reply 5m ago"),
		).toBeInTheDocument();

		await expect(canvas.getByRole("img", { name: "Private" })).toBeVisible();

		const single = canvas.getByRole("button", { name: /^Moderation notes/ });

		await expect(single.querySelector("[data-thread-last-reply]")).toBeNull();

		const row = canvas.getByRole("button", { name: /^Kingfisher sightings/ });

		await expect(row.querySelector("[data-thread-last-reply]")).not.toBeNull();
		await expect(row).toHaveTextContent("Latest reply:");

		await userEvent.click(row);
		await expect(onOpen).toHaveBeenCalledTimes(1);
	},
};

const MessageStub = (props: { name: string; text: string }) => {
	return (
		<div class="flex gap-3 px-2 pt-2">
			<span class="size-10 shrink-0 rounded-full bg-secondary" />
			<div class="flex min-w-0 flex-col gap-1">
				<span class="text-sm leading-4 font-semibold">{props.name}</span>
				<p class="m-0 text-base">{props.text}</p>
			</div>
		</div>
	);
};

export const InChannel: Story = {
	render: () => (
		<div class="flex min-h-screen flex-col gap-2 bg-background py-4 text-foreground">
			<MessageStub
				name="Lou"
				text="I have walked that path for years and never once have I seen one. Lucky you!"
			/>
			<div class="pr-2 pb-2 pl-15">
				<ThreadCard
					name="Kingfisher sightings"
					messageCount={5}
					age="1w"
					lastMessage={lastMessage}
					onOpen={onOpen}
				/>
			</div>
			<NewMessagesDivider />
			<MessageStub
				name="Robin"
				text="The crows have started following me on my run now"
			/>
			<div class="pr-2 pb-2 pl-15">
				<ThreadCard
					name="Crow whispering"
					messageCount={19}
					age="5m"
					typing={[robin, lou, kris]}
					unread
					onOpen={onOpen}
				/>
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		onOpen.mockClear();

		const canvas = within(canvasElement);
		const card = canvas.getByRole("button", { name: /^Kingfisher sightings/ });

		await userEvent.click(card);
		await expect(onOpen).toHaveBeenCalledTimes(1);
		await expect(canvas.getByText("New messages")).toBeVisible();

		await expect(
			canvas.getByText("Several people are typing..."),
		).toBeInTheDocument();
	},
};

const LONG_NAME =
	"A very long thread name about the kingfisher on the canal by the old stone bridge";

export const LongNames: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name={LONG_NAME}
				messageCount={12480}
				age="3w"
				lastMessage={{
					...lou,
					text: "This message is long enough that it has to be cut off at the end of the line",
				}}
				onOpen={onOpen}
			/>
			<ThreadCard
				name={LONG_NAME}
				messageCount={2}
				age="now"
				lastMessage={lastMessage}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		const names = within(canvasElement).getAllByText(LONG_NAME);

		await expect(names).toHaveLength(2);

		for (const name of names) {
			await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		}

		const row = canvasElement.querySelector<HTMLElement>("[data-thread]");

		await expect(row?.scrollWidth).toBeLessThanOrEqual(row?.clientWidth ?? 0);

		await expect(
			within(canvasElement).getByText("12,480 messages · last reply 3w ago"),
		).toBeVisible();

		await expect(
			within(canvasElement).getByText("2 messages · last reply now"),
		).toBeVisible();
	},
};

const READ_UNREAD = (tone: "card" | "secondary") => {
	return (
		<>
			<ThreadRow
				tone={tone}
				name="Kingfisher sightings"
				messageCount={5}
				age="1w"
				lastMessage={lastMessage}
				onOpen={onOpen}
			/>
			<ThreadRow
				tone={tone}
				name="Crow whispering"
				messageCount={19}
				age="5m"
				lastMessage={{ ...lou, text: "They brought me a shiny button today" }}
				unread
				onOpen={onOpen}
			/>
			<ThreadRow
				tone={tone}
				name="Moderation notes"
				messageCount={3}
				age="2d"
				lastMessage={{ ...kris, text: "Pinned the new rules, take a look." }}
				mentions={2}
				onOpen={onOpen}
			/>
		</>
	);
};

export const ReadAndUnread: Story = {
	render: () => (
		<div class="grid min-h-screen grid-cols-1 text-foreground">
			<div data-surface="popover" class="flex flex-col gap-3 bg-popover p-4">
				{READ_UNREAD("secondary")}
			</div>
			<div
				data-surface="background"
				class="flex flex-col gap-3 bg-background p-4"
			>
				{READ_UNREAD("card")}
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const rows = Array.from(
			canvasElement.querySelectorAll<HTMLElement>(
				"[data-surface=popover] [data-thread]",
			),
		);

		const [read, unread, mentioned] = rows;

		await expect(read).toHaveAttribute("data-state", "read");
		await expect(unread).toHaveAttribute("data-state", "unread");
		await expect(mentioned).toHaveAttribute("data-state", "unread");

		const style = (element: Element) => {
			return getComputedStyle(element);
		};

		await expect(style(read).borderTopColor).toBe("rgba(0, 0, 0, 0)");
		await expect(style(unread).borderTopColor).not.toBe("rgba(0, 0, 0, 0)");

		await expect(style(read).backgroundColor).not.toBe(
			style(unread).backgroundColor,
		);

		const name = (row: Element) => {
			return row.querySelector<HTMLElement>(
				"[data-thread-name]",
			) as HTMLElement;
		};

		await expect(style(name(read)).color).not.toBe(style(name(unread)).color);

		await expect(Number(style(name(unread)).fontWeight)).toBeGreaterThan(
			Number(style(name(read)).fontWeight),
		);

		await expect(unread.querySelector("[data-unread-dot]")).not.toBeNull();
		await expect(within(mentioned).getByText("2")).toBeVisible();
	},
};

const partyEmoji = {
	name: "party",
	src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="8" fill="#ffd857"/></svg>')}`,
};

export const LastMessagePreview: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name="Launch party"
				messageCount={12}
				age="3m"
				unread
				lastMessage={{
					...lou,
					text: "see you there :party:",
					parts: ["see you there ", partyEmoji],
				}}
				onOpen={onOpen}
			/>
			<ThreadRow
				name="Bird photos"
				messageCount={4}
				age="1h"
				lastMessage={{ ...robin, text: "Sent an image", attachment: "image" }}
				onOpen={onOpen}
			/>
			<ThreadRow
				name="Migration clips"
				messageCount={3}
				age="3h"
				lastMessage={{ ...robin, text: "Sent a video", attachment: "video" }}
				onOpen={onOpen}
			/>
			<ThreadRow
				name="Launch day"
				messageCount={12}
				age="5h"
				lastMessage={{ ...kris, text: "Sent a GIF", attachment: "gif" }}
				onOpen={onOpen}
			/>
			<ThreadCard
				name="Release notes"
				messageCount={2}
				age="2d"
				lastMessage={{ ...kris, text: "Sent a file", attachment: "file" }}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		const rows = Array.from(
			canvasElement.querySelectorAll<HTMLElement>("[data-thread]"),
		);

		const [emoji, image, video, gif, file] = rows;

		const emojiImage = emoji?.querySelector<HTMLImageElement>(
			"[data-thread-last-emoji]",
		);

		await expect(emojiImage).toHaveAttribute("alt", ":party:");

		await expect(
			emoji?.querySelector("[data-thread-last-text]")?.textContent,
		).toBe("see you there ");

		await expect(emoji?.querySelector("[data-thread-last-attachment]")).toBe(
			null,
		);

		await expect(
			image?.querySelector("[data-thread-last-attachment]"),
		).toHaveAttribute("aria-label", "Image attachment");

		await expect(
			video?.querySelector("[data-thread-last-attachment]"),
		).toHaveAttribute("aria-label", "Video attachment");

		await expect(
			gif?.querySelector("[data-thread-last-attachment]"),
		).toHaveAttribute("aria-label", "GIF attachment");

		await expect(
			file?.querySelector("[data-thread-last-attachment]"),
		).toHaveAttribute("aria-label", "File attachment");

		for (const row of rows) {
			const last = row.querySelector<HTMLElement>("[data-thread-last]");
			const bounds = last?.getBoundingClientRect();
			const card = row.getBoundingClientRect();

			await expect(bounds?.right ?? 0).toBeLessThanOrEqual(card.right);
		}
	},
};

export const BlockedLastMessage: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name="Heron spotting"
				messageCount={8}
				age="12m"
				unread
				lastMessage={{
					...kris,
					text: "It was right by the old mill.",
					blocked: true,
				}}
				onOpen={onOpen}
			/>
			<ThreadCard
				name="Mill walk on Sunday"
				messageCount={3}
				age="1d"
				lastMessage={{ ...kris, text: "Bring snacks", blocked: true }}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expect(
			canvas.queryByText("It was right by the old mill."),
		).toBeNull();

		await expect(canvas.queryByText("Kris")).toBeNull();

		const rows = canvasElement.querySelectorAll<HTMLElement>(
			"[data-thread-last-blocked]",
		);

		await expect(rows).toHaveLength(2);

		for (const row of rows) {
			const card = row.closest("[data-thread]")?.getBoundingClientRect();

			await expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(
				card?.right ?? 0,
			);
		}
	},
};

export const PendingPreviewEmoji: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name="Launch party"
				messageCount={12}
				age="3m"
				lastMessage={{
					...lou,
					text: "see you there",
					parts: ["see you there ", { name: "", src: "", pending: true }],
				}}
				onOpen={onOpen}
			/>
			<ThreadRow
				name="After party"
				messageCount={3}
				age="5m"
				lastMessage={{
					...robin,
					text: "on my way :party:",
					parts: ["on my way ", partyEmoji],
				}}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		const [pending, loaded] = Array.from(
			canvasElement.querySelectorAll<HTMLElement>("[data-thread]"),
		);

		const skeleton = pending?.querySelector<HTMLElement>(
			"[data-thread-last-emoji]",
		);

		await expect(skeleton).toHaveAttribute("data-custom-emoji-pending");
		await expect(skeleton).toHaveAttribute("data-skeleton");
		await expect(skeleton?.tagName).toBe("SPAN");
		await expect(pending?.querySelector("img")).toBeNull();

		const fit = inlineBoxAgainstCaps(skeleton as HTMLElement);

		await expect(Math.abs(fit.centerOffset)).toBeLessThanOrEqual(1);
		await expect(fit.heightRatio).toBeLessThanOrEqual(1.5);

		const image = loaded?.querySelector<HTMLImageElement>(
			"[data-thread-last-emoji]",
		);

		await expect(image).toHaveAttribute("alt", ":party:");
		await waitFor(() => expect(image).not.toHaveAttribute("data-skeleton"));
	},
};

export const Skeletons: Story = {
	render: () => (
		<ThreadsPage>
			<For each={[0, 1, 2]}>{() => <ThreadRowSkeleton />}</For>
			<ThreadCardSkeleton />
		</ThreadsPage>
	),
};

const Pair = (props: { real: JSX.Element; skeleton: JSX.Element }) => {
	return (
		<div data-pair-group="" class="flex flex-col gap-4">
			<div data-pair="real">{props.real}</div>
			<div data-pair="skeleton">{props.skeleton}</div>
		</div>
	);
};

export const SizeParity: Story = {
	render: () => (
		<div class="flex flex-col gap-8 bg-popover p-4 text-foreground">
			<Pair
				real={
					<ThreadCard
						name="Kingfisher sightings"
						messageCount={5}
						age="1w"
						lastMessage={lastMessage}
						onOpen={onOpen}
					/>
				}
				skeleton={<ThreadCardSkeleton />}
			/>
			<Pair
				real={
					<ThreadRow
						name="Crow whispering"
						messageCount={19}
						age="5m"
						lastMessage={lastMessage}
						onOpen={onOpen}
					/>
				}
				skeleton={<ThreadRowSkeleton />}
			/>
			<Pair
				real={
					<ThreadRow
						name="Crow whispering"
						messageCount={19}
						age="5m"
						typing={[robin, lou]}
						unread
					/>
				}
				skeleton={<ThreadRowSkeleton />}
			/>
			<Pair
				real={
					<ThreadCard
						name="Crow whispering"
						messageCount={19}
						age="5m"
						lastMessage={lastMessage}
						mentions={4}
						onOpen={onOpen}
					/>
				}
				skeleton={<ThreadCardSkeleton />}
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const groups =
			canvasElement.querySelectorAll<HTMLElement>("[data-pair-group]");

		for (const [index, group] of Array.from(groups).entries()) {
			const box = (kind: string) => {
				return group
					.querySelector(`[data-pair=${kind}]`)
					?.firstElementChild?.getBoundingClientRect();
			};

			const real = box("real");
			const skeleton = box("skeleton");

			await expect({
				index,
				width: Math.round(skeleton?.width ?? -1),
				height: Math.round(skeleton?.height ?? -1),
			}).toEqual({
				index,
				width: Math.round(real?.width ?? -2),
				height: Math.round(real?.height ?? -2),
			});
		}
	},
};

export const EqualTileInsets: Story = {
	render: () => (
		<div class="flex flex-col gap-4 bg-popover p-4 text-foreground">
			<ThreadCard
				name="Kingfisher sightings"
				messageCount={5}
				age="1w"
				lastMessage={lastMessage}
				onOpen={onOpen}
			/>
			<ThreadCard
				name="Crow whispering"
				messageCount={19}
				age="5m"
				lastMessage={lastMessage}
				mentions={4}
			/>
			<ThreadRow
				name="Crow whispering"
				messageCount={19}
				age="5m"
				lastMessage={lastMessage}
			/>
			<ThreadRow
				name="Crow whispering"
				messageCount={19}
				age="5m"
				typing={[robin, lou]}
				unread
			/>
		</div>
	),
	play: async ({ canvasElement }) => {
		const cards = canvasElement.querySelectorAll<HTMLElement>("[data-thread]");

		await expect(cards.length).toBe(4);

		for (const card of Array.from(cards)) {
			const outer = card.getBoundingClientRect();

			const tile = card
				.querySelector("[data-thread-tile]")
				?.getBoundingClientRect();

			if (!tile) throw new Error("missing tile");

			const left = tile.left - outer.left;
			const top = tile.top - outer.top;
			const bottom = outer.bottom - tile.bottom;

			await expect(Math.abs(top - left)).toBeLessThanOrEqual(0.5);
			await expect(Math.abs(bottom - left)).toBeLessThanOrEqual(0.5);
		}
	},
};

export const LastMessageSpoiler: Story = {
	render: () => (
		<ThreadsPage>
			<ThreadRow
				name="Launch party"
				messageCount={12}
				age="3m"
				lastMessage={{
					...lou,
					text: "the cake is a lie",
					parts: ["the cake is ", { spoiler: "a lie" }],
				}}
				onOpen={onOpen}
			/>
		</ThreadsPage>
	),
	play: async ({ canvasElement }) => {
		const spoiler = canvasElement.querySelector<HTMLElement>(
			"[data-thread] [data-preview-spoiler]",
		);

		await expect(spoiler).toHaveAttribute("aria-label", "Spoiler");
		await expect(spoiler).toHaveClass("text-transparent");
	},
};
