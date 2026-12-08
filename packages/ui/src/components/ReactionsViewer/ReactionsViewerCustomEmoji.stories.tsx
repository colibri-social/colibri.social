import { createSignal } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { storyImages } from "../Banner/story-images";
import type { CustomEmojiSummaryDetails } from "../EmojiPack/CustomEmojiSummary";
import { type ReactionGroup, ReactionsViewer } from "./ReactionsViewer";

const meta = {
	title: "Messaging/Reactions viewer/Custom emoji",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Platform = "mobile" | "desktop";

const iphone = { viewport: { defaultViewport: "iphone" } };
const onFollowChange = fn();
const onShowPack = fn();

const reaction = (name: string): ReactionGroup => {
	return {
		emoji: `:${name}:`,
		name,
		src: storyImages.tealIcon(),
		custom: true,
		count: 3,
		reactors: [
			{ id: "ana", name: "Ana Lima", handle: "ana.bsky.social" },
			{ id: "ben", name: "Ben", handle: "ben.colibri.social" },
			{ id: "lou", name: "Lou", handle: "lou.gg", mine: true },
		],
	};
};

const Harness = (props: {
	platform: Platform;
	name?: string;
	details: () => CustomEmojiSummaryDetails;
}) => {
	const [open, setOpen] = createSignal(true);

	return (
		<ReactionsViewer
			platform={props.platform}
			open={open()}
			onOpenChange={setOpen}
			reactions={[reaction(props.name ?? "partyparrot")]}
			customEmoji={() => props.details()}
			onRemove={fn()}
			onOpenProfile={fn()}
		/>
	);
};

const followable = (): CustomEmojiSummaryDetails => {
	return {
		handle: "parrots.colibri.social",
		source: "Bird Watchers",
		packName: "Party parrots",
		onFollowChange,
		onShowPack,
	};
};

const FollowToggle = (props: { platform: Platform }) => {
	const [followed, setFollowed] = createSignal(false);

	return (
		<Harness
			platform={props.platform}
			details={() => ({
				...followable(),
				followed: followed(),
				onFollowChange: async (follow) => {
					onFollowChange(follow);
					await new Promise((resolve) => setTimeout(resolve, 600));
					setFollowed(follow);
				},
			})}
		/>
	);
};

const openDialog = async () => {
	return screen.findByRole("dialog", { name: "Reactions" });
};

const summaryOf = (dialog: HTMLElement) => {
	return dialog.querySelector<HTMLElement>("[data-custom-emoji-summary]");
};

const expectActions = async (dialog: HTMLElement, labels: string[]) => {
	const actions = summaryOf(dialog)?.querySelector(
		"[data-custom-emoji-actions]",
	);

	const found = Array.from(actions?.querySelectorAll("button") ?? []).map(
		(button) => button.textContent?.trim(),
	);

	await expect(found).toEqual(labels);
};

export const Desktop: Story = {
	render: () => <FollowToggle platform="desktop" />,
	play: async () => {
		onFollowChange.mockClear();
		onShowPack.mockClear();

		const dialog = await openDialog();

		await expect(summaryOf(dialog)).toHaveAttribute("data-layout", "compact");
		await expectActions(dialog, ["Follow emoji", "Show pack"]);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Follow emoji" }),
		);

		await expect(onFollowChange).toHaveBeenCalledWith(true);

		await waitFor(() =>
			expect(
				within(dialog).getByRole("button", { name: "Unfollow emoji" }),
			).toBeVisible(),
		);

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Show pack" }),
		);

		await expect(onShowPack).toHaveBeenCalledOnce();
		await expectNoLayoutIssues(dialog);
	},
};

export const Mobile: Story = {
	parameters: iphone,
	render: () => <FollowToggle platform="mobile" />,
	play: async () => {
		const dialog = await openDialog();

		await expect(summaryOf(dialog)).toHaveAttribute("data-layout", "stacked");
		await expectActions(dialog, ["Follow emoji", "Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const Followed: Story = {
	render: () => (
		<Harness
			platform="desktop"
			details={() => ({ ...followable(), followed: true })}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expectActions(dialog, ["Unfollow emoji", "Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const OwnEmoji: Story = {
	render: () => (
		<Harness
			platform="desktop"
			details={() => ({
				handle: "lou.gg",
				packName: "My parrots",
				onShowPack,
			})}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expectActions(dialog, ["Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const CoveredByPack: Story = {
	parameters: iphone,
	render: () => (
		<Harness
			platform="mobile"
			details={() => ({
				...followable(),
				followed: true,
				onFollowChange: undefined,
			})}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expectActions(dialog, ["Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const NoActions: Story = {
	render: () => (
		<Harness
			platform="desktop"
			details={() => ({ handle: "lou.gg", source: "Your emoji" })}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expect(
			summaryOf(dialog)?.querySelector("[data-custom-emoji-actions]"),
		).toBeNull();

		await expectNoLayoutIssues(dialog);
	},
};

const longDetails = (): CustomEmojiSummaryDetails => {
	return {
		handle: "a-very-long-handle-for-an-emoji-owner.colibri.social",
		source: "The International Society of Parrot Enthusiasts",
		packName: "Every single parrot we could find, animated",
		onFollowChange,
		onShowPack,
	};
};

export const LongNamesDesktop: Story = {
	render: () => (
		<Harness
			platform="desktop"
			name="partyparrot_extremely_fast_rainbow_edition"
			details={longDetails}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expectActions(dialog, ["Follow emoji", "Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const LongNamesMobile: Story = {
	parameters: iphone,
	render: () => (
		<Harness
			platform="mobile"
			name="partyparrot_extremely_fast_rainbow_edition"
			details={longDetails}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await expectActions(dialog, ["Follow emoji", "Show pack"]);
		await expectNoLayoutIssues(dialog);
	},
};

export const FollowFails: Story = {
	render: () => (
		<Harness
			platform="desktop"
			details={() => ({
				...followable(),
				onFollowChange: async () => {
					throw new Error("offline");
				},
			})}
		/>
	),
	play: async () => {
		const dialog = await openDialog();

		await userEvent.click(
			within(dialog).getByRole("button", { name: "Follow emoji" }),
		);

		await expect(await within(dialog).findByRole("alert")).toHaveTextContent(
			"Couldn't update your emoji. Try again.",
		);

		await expectNoLayoutIssues(dialog);
	},
};
