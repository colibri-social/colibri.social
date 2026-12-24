import { InboxIcon } from "@solar-icons/solid/bold/inbox";
import { createSignal, For } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { storyImages } from "../Banner/story-images";
import { CategoryHeader } from "../Channels/Category";
import { ChannelListHeader } from "../Channels/ChannelListHeader";
import { ChannelRow, VoiceChannelRow } from "../Channels/ChannelRow";
import { DropdownMenu, MenuDrawer } from "../DropdownMenu/DropdownMenu";
import { InviteTable } from "../Invite/InviteTable";
import { FIXED_NOW, inviteFixtures } from "../Invite/invite-fixtures";
import { MemberRow } from "../Members/MemberRow";
import { InviteCard } from "../Settings/Settings";
import {
	SpaceRail,
	SpaceRailAction,
	SpaceRailItem,
} from "../SpaceRail/SpaceRail";
import { CategoryContextMenu } from "./CategoryMenu";
import { ChannelContextMenu, VoiceChannelContextMenu } from "./ChannelMenu";
import { InboxContextMenu } from "./InboxMenu";
import { inviteMenuEntries } from "./InviteMenu";
import { MemberContextMenu, type MemberMenuRole } from "./MemberMenu";
import { ContextMenu, MenuItem, MenuSeparator } from "./Menu";
import { MessageContextMenu } from "./MessageMenu";
import { SpaceContextMenu } from "./SpaceMenu";
import { ThreadContextMenu } from "./ThreadMenu";

const meta = {
	title: "Overlays/Context menu",
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const rightClick = (element: Element, at?: { x: number; y: number }) => {
	const rect = element.getBoundingClientRect();

	element.dispatchEvent(
		new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			button: 2,
			clientX: at?.x ?? rect.left + 24,
			clientY: at?.y ?? rect.top + 16,
		}),
	);
};

const onCopy = fn();
const onDelete = fn();

export const Generic: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ContextMenu
				menu={
					<>
						<MenuItem label="Copy" onSelect={onCopy} />
						<MenuItem label="Disabled item" disabled />
						<MenuSeparator />
						<MenuItem label="Delete" tone="destructive" onSelect={onDelete} />
					</>
				}
			>
				<div
					data-testid="area"
					class="flex h-40 items-center justify-center rounded-surface border border-dashed border-border text-sm text-muted-foreground"
				>
					Right-click anywhere in this area
				</div>
			</ContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onCopy.mockClear();
		onDelete.mockClear();

		const area = within(canvasElement).getByTestId("area");

		const menu = await waitFor(() => {
			if (!screen.queryByRole("menu")) rightClick(area);

			return screen.getByRole("menu");
		});

		await expect(
			await within(menu).findByRole("menuitem", { name: "Disabled item" }),
		).toHaveAttribute("aria-disabled", "true");

		await userEvent.keyboard("{ArrowDown}");
		await userEvent.keyboard("{Enter}");
		await expect(onCopy).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

const onOpenLink = fn();
const onCopyMessageAtUri = fn();
const onShowMessageOnPdsls = fn();

const onCopyImage = fn();
const onDownloadImage = fn();

export const MessageImageMenu: Story = {
	name: "Message menu on an image",
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<MessageContextMenu
				image={{ onCopy: onCopyImage, onDownload: onDownloadImage }}
				onReply={fn()}
				onCopyText={fn()}
				onDelete={fn()}
			>
				<div
					data-testid="image-message"
					class="rounded-control px-4 py-3 text-base hover:bg-card"
				>
					Right-click the image in this message.
				</div>
			</MessageContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onCopyImage.mockClear();
		onDownloadImage.mockClear();

		const message = within(canvasElement).getByTestId("image-message");

		const menu = await waitFor(() => {
			if (!screen.queryByRole("menu")) rightClick(message);

			return screen.getByRole("menu");
		});

		const labels = within(menu)
			.getAllByRole("menuitem")
			.map((item) => item.textContent?.trim());

		await expect(labels).toEqual([
			"Copy image",
			"Download image",
			"Reply",
			"Copy text",
			"Delete message",
		]);

		const download = within(menu).getByRole("menuitem", {
			name: "Download image",
		});

		const reply = within(menu).getByRole("menuitem", { name: "Reply" });

		const follows = (a: Node, b: Node) => {
			return !!(
				a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
			);
		};

		const between = Array.from(
			menu.querySelectorAll('[role="separator"], hr'),
		).filter(
			(separator) => follows(download, separator) && follows(separator, reply),
		);

		await expect(between).toHaveLength(1);
		await userEvent.keyboard("{ArrowDown}");

		await expect(document.activeElement?.textContent?.trim()).toBe(
			"Copy image",
		);

		await userEvent.keyboard("{Enter}");
		await expect(onCopyImage).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	},
};

export const MessageMenu: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<MessageContextMenu
				link={{ onOpen: onOpenLink, onCopy: fn() }}
				onEdit={fn()}
				onReply={fn()}
				onForward={fn()}
				onOpenThread={fn()}
				onSelect={fn()}
				onCopyText={fn()}
				gif={{ saved: true, onToggle: fn() }}
				onLinkPreviews={fn()}
				onViewReactions={fn()}
				developerMode
				onCopyAtUri={onCopyMessageAtUri}
				onShowInExplorer={onShowMessageOnPdsls}
				onDelete={fn()}
			>
				<div
					data-testid="message"
					class="rounded-control px-4 py-3 text-base hover:bg-card"
				>
					Right-click this message. It has a link, a saved GIF and every action.
				</div>
			</MessageContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onOpenLink.mockClear();

		const message = within(canvasElement).getByTestId("message");

		const menu = await waitFor(() => {
			if (!screen.queryByRole("menu")) rightClick(message);

			return screen.getByRole("menu");
		});

		await within(menu).findByRole("menuitem", { name: "Delete message" });

		const labels = within(menu)
			.getAllByRole("menuitem")
			.map((item) => item.textContent?.trim());

		await expect(labels).toEqual([
			"Copy link",
			"Open link",
			"Edit message",
			"Reply",
			"Forward",
			"Open thread",
			"Move messages",
			"Copy text",
			"Remove saved GIF",
			"Link previews",
			"View reactions",
			"Developer mode",
			"Delete message",
		]);

		await expect(
			within(menu).getByRole("menuitem", { name: "Delete message" }),
		).toHaveAttribute("data-tone", "destructive");

		await expectNoLayoutIssues(menu);
		onCopyMessageAtUri.mockClear();
		onShowMessageOnPdsls.mockClear();
		await userEvent.keyboard("{End}");
		await expectHighlighted(menu, "Delete message");
		await userEvent.keyboard("{ArrowUp}");
		await expectHighlighted(menu, "Developer mode");
		await userEvent.keyboard("{ArrowRight}");

		const submenu = await screen.findByRole("menu", { name: "Developer mode" });

		await expect(itemNames(submenu)).toEqual(["Copy AT-URI", "Show on PDSls"]);
		await expectNoLayoutIssues(submenu);
		await expectHighlighted(submenu, "Copy AT-URI");
		await userEvent.keyboard("{Enter}");
		await expect(onCopyMessageAtUri).toHaveBeenCalledTimes(1);
		await expect(onShowMessageOnPdsls).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		const again = await waitFor(() => {
			if (!screen.queryByRole("menu")) rightClick(message);

			return screen.getByRole("menu");
		});

		await userEvent.click(
			within(again).getByRole("menuitem", { name: "Open link" }),
		);

		await expect(onOpenLink).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

const onRetryPending = fn();
const onDeletePending = fn();

export const PendingMessageMenu: Story = {
	render: () => (
		<div class="flex min-h-screen flex-col gap-6 bg-background p-8">
			<MessageContextMenu
				onCopyText={fn()}
				link={{ onOpen: fn(), onCopy: fn() }}
				image={{ onCopy: fn() }}
				onDelete={onDeletePending}
			>
				<div
					data-testid="pending"
					class="rounded-control px-4 py-3 text-base opacity-60 hover:bg-card"
				>
					Still sending, with a link and an image.
				</div>
			</MessageContextMenu>
			<MessageContextMenu
				onRetry={onRetryPending}
				onCopyText={fn()}
				onDelete={onDeletePending}
			>
				<div
					data-testid="failed"
					class="rounded-control px-4 py-3 text-base text-destructive hover:bg-card"
				>
					This one failed to send.
				</div>
			</MessageContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onRetryPending.mockClear();
		onDeletePending.mockClear();

		const canvas = within(canvasElement);

		const open = (target: HTMLElement) => {
			return waitFor(() => {
				if (!screen.queryByRole("menu")) rightClick(target);

				return screen.getByRole("menu");
			});
		};

		const pending = await open(canvas.getByTestId("pending"));

		await within(pending).findByRole("menuitem", { name: "Delete message" });

		await expect(itemNames(pending)).toEqual([
			"Copy link",
			"Open link",
			"Copy image",
			"Copy text",
			"Delete message",
		]);

		await expectNoLayoutIssues(pending);

		await userEvent.click(
			within(pending).getByRole("menuitem", { name: "Delete message" }),
		);

		await expect(onDeletePending).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		const failed = await open(canvas.getByTestId("failed"));

		await within(failed).findByRole("menuitem", { name: "Retry" });

		await expect(itemNames(failed)).toEqual([
			"Retry",
			"Copy text",
			"Delete message",
		]);

		await expectNoLayoutIssues(failed);

		await userEvent.click(
			within(failed).getByRole("menuitem", { name: "Retry" }),
		);

		await expect(onRetryPending).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

const spy = {
	markChannelRead: fn(),
	muteChannel: fn(),
	copyAtUri: fn(),
	copyInvite: fn(),
	deleteCategory: fn(),
	leave: fn(),
	openChat: fn(),
	markVoiceRead: fn(),
	muteVoice: fn(),
	clearInbox: fn(),
	markInboxRead: fn(),
};

const resetSpies = () => {
	for (const value of Object.values(spy)) value.mockClear();
};

const noop = () => {};

const railSpaces = [
	{
		id: "flock",
		name: "Colibri Social Flock",
		iconSrc: storyImages.violetIcon(),
	},
	{ id: "birds", name: "Bird watchers", iconSrc: storyImages.tealIcon() },
	{ id: "canal", name: "Canal walks", iconSrc: storyImages.amberIcon() },
];

const Sidebar = (props: {
	member?: boolean;
	developerMode?: boolean;
	inboxCount?: number;
	settingsBadge?: number;
}) => {
	const admin = () => {
		return !props.member;
	};

	const developerMode = () => {
		return props.developerMode ?? true;
	};

	const manage = () => {
		return admin() ? noop : undefined;
	};

	const [channelMuted, setChannelMuted] = createSignal(false);
	const [categoryMuted, setCategoryMuted] = createSignal(false);
	const [spaceMuted, setSpaceMuted] = createSignal(false);
	const [connected, setConnected] = createSignal(false);
	const [voiceMuted, setVoiceMuted] = createSignal(false);

	const channel = (name: string, preview: string) => {
		return (
			<ChannelContextMenu
				name={name}
				onMarkAsRead={name === "general" ? spy.markChannelRead : noop}
				muted={name === "general" && channelMuted()}
				onMutedChange={(muted) => {
					spy.muteChannel(muted);

					if (name === "general") setChannelMuted(muted);
				}}
				onStartThread={noop}
				onShowThreads={noop}
				onCopyLink={noop}
				onDuplicate={manage()}
				onEdit={manage()}
				onDelete={manage()}
				developerMode={developerMode()}
				onCopyAtUri={spy.copyAtUri}
				onShowInExplorer={noop}
			>
				<ChannelRow
					name={name}
					platform="desktop"
					active={name === "general"}
					unread={name !== "general"}
					muted={name === "general" && channelMuted()}
					preview={{ author: "Lou", text: preview }}
					onOpenSettings={manage()}
				/>
			</ChannelContextMenu>
		);
	};

	return (
		<div class="flex h-dvh min-w-[1040px] bg-background text-foreground">
			<SpaceRail
				platform="desktop"
				leading={
					<InboxContextMenu
						class="contents"
						count={props.inboxCount ?? 3}
						unread={props.inboxCount ?? 3}
						onClearInbox={spy.clearInbox}
						onMarkAllRead={spy.markInboxRead}
					>
						<SpaceRailAction
							label="Inbox"
							icon={<InboxIcon />}
							onClick={noop}
						/>
					</InboxContextMenu>
				}
				onCreate={noop}
				onDiscover={noop}
			>
				<For each={railSpaces}>
					{(entry, index) => (
						<SpaceContextMenu
							name={entry.name}
							class="contents"
							onInvite={noop}
							onOpenSettings={manage()}
							settingsBadge={props.settingsBadge}
							onOpenNotificationSettings={noop}
							onMarkAsRead={noop}
							muted={spaceMuted()}
							onMutedChange={setSpaceMuted}
							onCreateChannel={manage()}
							onCreateCategory={manage()}
							onReorderChannels={manage()}
							developerMode={developerMode()}
							onCopyAtUri={spy.copyAtUri}
							onShowInExplorer={noop}
							onLeave={admin() ? undefined : spy.leave}
						>
							<SpaceRailItem
								name={entry.name}
								iconSrc={entry.iconSrc}
								active={index() === 0}
								onSelect={noop}
							/>
						</SpaceContextMenu>
					)}
				</For>
			</SpaceRail>
			<div class="relative flex w-72 shrink-0 flex-col overflow-y-auto rounded-tl-sheet border-0 border-r border-solid border-border bg-card">
				<ChannelListHeader
					platform="desktop"
					name="Colibri Social Flock"
					iconSrc={storyImages.violetIcon()}
					memberCount={99}
					ownerHandle="lou.gg"
					onOpenSpace={noop}
				/>
				<section aria-label="Birding" class="flex w-full flex-col gap-2 p-2">
					<CategoryContextMenu
						name="Birding"
						onMarkAsRead={noop}
						muted={categoryMuted()}
						onMutedChange={setCategoryMuted}
						onEdit={manage()}
						onCreateChannel={manage()}
						onDelete={admin() ? spy.deleteCategory : undefined}
						developerMode={developerMode()}
						onCopyAtUri={spy.copyAtUri}
					>
						<CategoryHeader
							name="Birding"
							onToggle={noop}
							onCreateChannel={manage()}
							onOpenSettings={manage()}
						/>
					</CategoryContextMenu>
					{channel("general", "Kingfisher by the bridge")}
					{channel("photos", "Heron at dawn")}
					<VoiceChannelContextMenu
						name="Birdwatch call"
						onMarkAsRead={spy.markVoiceRead}
						muted={voiceMuted()}
						onMutedChange={(muted) => {
							spy.muteVoice(muted);
							setVoiceMuted(muted);
						}}
						connected={connected()}
						onConnectedChange={setConnected}
						onOpenChat={spy.openChat}
						onCopyLink={noop}
						onDuplicate={manage()}
						onEdit={manage()}
						onDelete={manage()}
						developerMode={developerMode()}
						onCopyAtUri={spy.copyAtUri}
					>
						<VoiceChannelRow
							name="Birdwatch call"
							platform="desktop"
							joined={connected()}
							unread
							mentions={2}
							muted={voiceMuted()}
							onOpenSettings={manage()}
						/>
					</VoiceChannelContextMenu>
				</section>
			</div>
			<main class="min-w-0 flex-1 bg-popover" />
		</div>
	);
};

const stubClipboard = () => {
	const writeText = fn(async (_value: string) => {});

	Object.defineProperty(navigator, "clipboard", {
		configurable: true,
		value: { writeText },
	});

	return writeText;
};

const InviteLinks = (props: { member?: boolean }) => {
	return (
		<div class="min-h-screen bg-background p-8 text-foreground">
			<div class="max-w-[878px]">
				<InviteTable
					invites={inviteFixtures.slice(0, 3)}
					now={FIXED_NOW}
					spaceName="Colibri Social Flock"
					onCopy={(invite) => spy.copyInvite(invite.code)}
					onShare={noop}
					onDelete={props.member ? undefined : noop}
				/>
			</div>
		</div>
	);
};

const openMenu = async (
	trigger: Element,
	name: string,
	at?: { x: number; y: number },
) => {
	return waitFor(() => {
		if (!screen.queryByRole("menu", { name })) rightClick(trigger, at);

		return screen.getByRole("menu", { name });
	});
};

const closeWithEscape = async () => {
	await userEvent.keyboard("{Escape}");

	await waitFor(() => expect(screen.queryByRole("menu")).toBeNull(), {
		timeout: 3000,
	});
};

const waitForClosed = () => {
	return waitFor(() => expect(screen.queryByRole("menu")).toBeNull(), {
		timeout: 3000,
	});
};

const visibleName = (item: Element | null) => {
	if (!item) return undefined;

	const copy = item.cloneNode(true) as Element;

	for (const hidden of copy.querySelectorAll("[aria-hidden=true]")) {
		hidden.remove();
	}

	return copy.textContent?.trim();
};

const itemNames = (menu: HTMLElement) => {
	return within(menu).getAllByRole("menuitem").map(visibleName);
};

const groupNames = (menu: HTMLElement) => {
	return within(menu)
		.getAllByRole("group")
		.map((group) =>
			document
				.getElementById(group.getAttribute("aria-labelledby") ?? "")
				?.textContent?.trim(),
		)
		.filter(Boolean);
};

const expectHighlighted = async (menu: HTMLElement, name: string) => {
	return waitFor(() =>
		expect(visibleName(menu.querySelector("[data-highlighted]"))).toBe(name),
	);
};

const expectInsideViewport = (element: HTMLElement) => {
	const rect = element.getBoundingClientRect();

	expect(rect.left).toBeGreaterThanOrEqual(0);
	expect(rect.top).toBeGreaterThanOrEqual(0);
	expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
	expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight);
};

type Canvas = ReturnType<typeof within>;

const generalRow = (canvas: Canvas) => {
	return canvas.getByRole("button", { name: /^general/ });
};

const voiceRow = (canvas: Canvas) => {
	return canvas.getByRole("button", { name: /^Birdwatch call/ });
};

const categoryHeader = (canvas: Canvas) => {
	return canvas.getByRole("button", { name: "Birding" });
};

const inboxAction = (canvas: Canvas) => {
	return canvas.getByRole("button", { name: "Inbox" });
};

const railItem = (canvas: Canvas) => {
	return canvas.getByRole("button", { name: "Colibri Social Flock" });
};

const inviteRow = (canvasElement: HTMLElement) => {
	const row = canvasElement.querySelector('[data-table-row="kjAnf91jad92Q"]');

	if (!row) throw new Error("invite row kjAnf91jad92Q missing");

	return row;
};

const SPACE_MENU = "Colibri Social Flock, Space options";
const INVITE_MENU = "Invite kjAnf91jad92Q options";

export const ChannelMenu: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);
		const menu = await openMenu(generalRow(canvas), "general options");

		await expect(groupNames(menu)).toEqual([
			"Notifications",
			"Threads",
			"Share",
			"Manage",
		]);

		await expect(itemNames(menu)).toEqual([
			"Mark as read",
			"Start a thread",
			"Show all threads",
			"Copy channel link",
			"Duplicate",
			"Edit channel",
			"Developer mode",
			"Delete channel",
		]);

		await expect(
			within(menu).getByRole("menuitem", { name: "Delete channel" }),
		).toHaveAttribute("data-tone", "destructive");

		const mute = within(menu).getByRole("menuitemcheckbox", {
			name: "Mute channel",
		});

		await expect(mute).toHaveAttribute("aria-checked", "false");

		await userEvent.keyboard("{ArrowDown}");
		await expectHighlighted(menu, "Mark as read");
		await userEvent.keyboard("{ArrowDown}");
		await expectHighlighted(menu, "Mute channel");
		await userEvent.keyboard("{Enter}");
		await expect(spy.muteChannel).toHaveBeenCalledWith(true);
		await waitFor(() => expect(mute).toHaveAttribute("aria-checked", "true"));

		await expect(screen.getByRole("menu", { name: "general options" })).toBe(
			menu,
		);

		await userEvent.keyboard("{End}");
		await expectHighlighted(menu, "Delete channel");
		await userEvent.keyboard("{ArrowUp}");
		await expectHighlighted(menu, "Developer mode");
		await userEvent.keyboard("{ArrowRight}");

		const submenu = await screen.findByRole("menu", { name: "Developer mode" });

		await expectHighlighted(submenu, "Copy AT-URI");
		await expect(itemNames(submenu)).toEqual(["Copy AT-URI", "Show on PDSls"]);
		await userEvent.keyboard("{ArrowLeft}");

		await waitFor(() =>
			expect(screen.queryByRole("menu", { name: "Developer mode" })).toBeNull(),
		);

		await expectHighlighted(menu, "Developer mode");
		await userEvent.keyboard("{ArrowRight}");
		await screen.findByRole("menu", { name: "Developer mode" });
		await userEvent.keyboard("{Enter}");
		await expect(spy.copyAtUri).toHaveBeenCalledTimes(1);
		await waitForClosed();

		const again = await openMenu(generalRow(canvas), "general options");

		await userEvent.click(
			within(again).getByRole("menuitem", { name: "Mark as read" }),
		);

		await expect(spy.markChannelRead).toHaveBeenCalledTimes(1);
		await waitForClosed();

		await waitFor(() =>
			expect(canvasElement.closest("[aria-hidden]")).toBeNull(),
		);
	},
};

export const VoiceChannelMenu: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		resetSpies();

		const menu = await openMenu(voiceRow(canvas), "Birdwatch call options");

		await expect(groupNames(menu)).toEqual([
			"Notifications",
			"Voice",
			"Share",
			"Manage",
		]);

		await expect(itemNames(menu)).toEqual([
			"Mark as read",
			"Join voice",
			"Open chat",
			"Copy channel link",
			"Duplicate",
			"Edit channel",
			"Developer mode",
			"Delete channel",
		]);

		const mute = within(menu).getByRole("menuitemcheckbox", {
			name: "Mute channel",
		});

		await expect(mute).toHaveAttribute("aria-checked", "false");
		await userEvent.click(mute);
		await expect(spy.muteVoice).toHaveBeenCalledWith(true);
		await waitFor(() => expect(mute).toHaveAttribute("aria-checked", "true"));
		await closeWithEscape();

		const marking = await openMenu(voiceRow(canvas), "Birdwatch call options");

		await userEvent.click(
			within(marking).getByRole("menuitem", { name: "Mark as read" }),
		);

		await expect(spy.markVoiceRead).toHaveBeenCalledTimes(1);
		await waitForClosed();

		const joining = await openMenu(voiceRow(canvas), "Birdwatch call options");

		await userEvent.click(
			within(joining).getByRole("menuitem", { name: "Join voice" }),
		);

		await waitForClosed();

		const again = await openMenu(voiceRow(canvas), "Birdwatch call options");

		await waitFor(() =>
			expect(
				within(again).getByRole("menuitem", { name: "Leave voice" }),
			).toBeVisible(),
		);

		spy.openChat.mockClear();

		await userEvent.click(
			within(again).getByRole("menuitem", { name: "Open chat" }),
		);

		await waitForClosed();
		await expect(spy.openChat).toHaveBeenCalledTimes(1);
	},
};

export const CategoryMenu: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);
		const menu = await openMenu(categoryHeader(canvas), "Birding options");

		await expect(groupNames(menu)).toEqual(["Notifications", "Manage"]);

		await expect(itemNames(menu)).toEqual([
			"Mark as read",
			"Edit category",
			"Create channel",
			"Developer mode",
			"Delete category",
		]);

		await expect(
			within(menu).getByRole("menuitemcheckbox", { name: "Mute category" }),
		).toHaveAttribute("aria-checked", "false");

		const remove = within(menu).getByRole("menuitem", {
			name: "Delete category",
		});

		await expect(remove).toHaveAttribute("data-tone", "destructive");
		await userEvent.click(remove);
		await expect(spy.deleteCategory).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

export const SpaceMenu: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = await openMenu(railItem(canvas), SPACE_MENU);

		await expect(groupNames(menu)).toEqual([
			"Space",
			"Notifications",
			"Channels",
		]);

		await expect(itemNames(menu)).toEqual([
			"Invite people",
			"Manage Space",
			"Notification settings",
			"Mark as read",
			"Create channel",
			"Create category",
			"Reorder channels",
			"Developer mode",
		]);

		const mute = within(menu).getByRole("menuitemcheckbox", {
			name: "Mute Space",
		});

		await userEvent.click(mute);
		await waitFor(() => expect(mute).toHaveAttribute("aria-checked", "true"));

		await userEvent.hover(
			within(menu).getByRole("menuitem", { name: "Developer mode" }),
		);

		const submenu = await screen.findByRole("menu", { name: "Developer mode" });

		await expect(itemNames(submenu)).toEqual(["Copy DID", "Show on PDSls"]);
		await closeWithEscape();
	},
};

export const SpaceMenuPendingRequests: Story = {
	render: () => <Sidebar settingsBadge={3} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = await openMenu(railItem(canvas), SPACE_MENU);

		const manage = within(menu).getByRole("menuitem", {
			name: /^Manage Space ?, 3 pending requests$/,
		});

		await expect(
			manage.querySelector("[data-pending-badge]"),
		).toHaveTextContent("3");

		await expect(
			within(menu)
				.getByRole("menuitem", { name: "Invite people" })
				.querySelector("[data-pending-badge]"),
		).toBeNull();

		await expectNoLayoutIssues(menu);
		await closeWithEscape();
	},
};

export const InboxMenu: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);
		const menu = await openMenu(inboxAction(canvas), "Inbox options");

		await expect(itemNames(menu)).toEqual([
			"Clear Inbox",
			"Mark everything as read",
		]);

		await expect(menu.querySelectorAll('[role="menuitem"] svg').length).toBe(2);
		await expectNoLayoutIssues(menu);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Mark everything as read" }),
		);

		await expect(spy.markInboxRead).toHaveBeenCalledTimes(1);
		await waitForClosed();

		const again = await openMenu(inboxAction(canvas), "Inbox options");

		await userEvent.click(
			within(again).getByRole("menuitem", { name: "Clear Inbox" }),
		);

		await expect(spy.clearInbox).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

export const InboxMenuEmpty: Story = {
	render: () => <Sidebar inboxCount={0} />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);
		const menu = await openMenu(inboxAction(canvas), "Inbox options");

		for (const name of ["Clear Inbox", "Mark everything as read"]) {
			await expect(
				within(menu).getByRole("menuitem", { name }),
			).toHaveAttribute("aria-disabled", "true");
		}

		await closeWithEscape();
		await expect(spy.clearInbox).not.toHaveBeenCalled();
		await expect(spy.markInboxRead).not.toHaveBeenCalled();
	},
};

export const InviteMenu: Story = {
	render: () => <InviteLinks />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const writeText = stubClipboard();
		const menu = await openMenu(inviteRow(canvasElement), INVITE_MENU);

		await expect(itemNames(menu)).toEqual([
			"Copy invite link",
			"Share invite",
			"Delete invite link",
		]);

		await expect(
			within(menu).getByRole("menuitem", { name: "Delete invite link" }),
		).toHaveAttribute("data-tone", "destructive");

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Copy invite link" }),
		);

		await waitFor(() =>
			expect(spy.copyInvite).toHaveBeenCalledWith("kjAnf91jad92Q"),
		);

		await expect(writeText).toHaveBeenCalledWith(
			"https://colibri.social/invite/kjAnf91jad92Q",
		);

		await waitForClosed();
	},
};

export const InviteMenuMember: Story = {
	render: () => <InviteLinks member />,
	play: async ({ canvasElement }) => {
		const menu = await openMenu(inviteRow(canvasElement), INVITE_MENU);

		await expect(itemNames(menu)).toEqual(["Copy invite link", "Share invite"]);
		await closeWithEscape();
	},
};

const InviteCardMenu = () => {
	const [open, setOpen] = createSignal(false);

	return (
		<div class="min-h-screen bg-background p-4 text-foreground">
			<InviteCard
				code="kjAnf91jad92Q"
				copyValue="https://colibri.social/invite/kjAnf91jad92Q"
				expires="Never"
				creator={{ handle: "timtinkers.online" }}
				uses={69}
				onMenu={() => setOpen(true)}
			/>
			<DropdownMenu
				platform="mobile"
				label={INVITE_MENU}
				open={open()}
				onOpenChange={setOpen}
				triggerProps={{ hidden: true }}
				items={inviteMenuEntries({
					onCopyLink: () => spy.copyInvite("kjAnf91jad92Q"),
					onShare: noop,
					onDelete: noop,
				})}
			/>
		</div>
	);
};

export const InviteCardDrawer: Story = {
	parameters: { viewport: { defaultViewport: "iphone" } },
	render: () => <InviteCardMenu />,
	play: async ({ canvasElement }) => {
		resetSpies();

		await userEvent.click(
			within(canvasElement).getByRole("button", {
				name: "More actions for invite kjAnf91jad92Q",
			}),
		);

		const drawer = await screen.findByRole("dialog", { name: INVITE_MENU });

		await expect(
			within(drawer)
				.getAllByRole("button")
				.map((button) => button.textContent?.trim()),
		).toEqual(["Copy invite link", "Share invite", "Delete invite link"]);

		await userEvent.click(
			within(drawer).getByRole("button", { name: "Copy invite link" }),
		);

		await expect(spy.copyInvite).toHaveBeenCalledWith("kjAnf91jad92Q");

		await waitFor(
			() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
			{ timeout: 2000 },
		);
	},
};

export const MemberPermissions: Story = {
	render: () => <Sidebar member />,
	play: async ({ canvasElement }) => {
		resetSpies();

		const canvas = within(canvasElement);
		const channel = await openMenu(generalRow(canvas), "general options");

		await expect(itemNames(channel)).toEqual([
			"Mark as read",
			"Start a thread",
			"Show all threads",
			"Copy channel link",
			"Developer mode",
		]);

		await closeWithEscape();

		const voice = await openMenu(voiceRow(canvas), "Birdwatch call options");

		await expect(itemNames(voice)).toEqual([
			"Mark as read",
			"Join voice",
			"Open chat",
			"Copy channel link",
			"Developer mode",
		]);

		await closeWithEscape();

		const category = await openMenu(categoryHeader(canvas), "Birding options");

		await expect(itemNames(category)).toEqual([
			"Mark as read",
			"Developer mode",
		]);

		await closeWithEscape();

		const space = await openMenu(railItem(canvas), SPACE_MENU);

		await expect(itemNames(space)).toEqual([
			"Invite people",
			"Notification settings",
			"Mark as read",
			"Developer mode",
			"Leave Space",
		]);

		await userEvent.click(
			within(space).getByRole("menuitem", { name: "Leave Space" }),
		);

		await expect(spy.leave).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

export const DeveloperModeOff: Story = {
	render: () => <Sidebar developerMode={false} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const targets: [Element, string][] = [
			[generalRow(canvas), "general options"],
			[voiceRow(canvas), "Birdwatch call options"],
			[categoryHeader(canvas), "Birding options"],
			[railItem(canvas), SPACE_MENU],
		];

		for (const [trigger, name] of targets) {
			const menu = await openMenu(trigger, name);
			const names = itemNames(menu);

			for (const hidden of [
				"Developer mode",
				"Copy AT-URI",
				"Copy DID",
				"Show on PDSls",
			]) {
				await expect(names).not.toContain(hidden);
			}

			await closeWithEscape();
		}
	},
};

export const ViewportEdges: Story = {
	render: () => <Sidebar />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const corners = [
			{ x: window.innerWidth - 2, y: window.innerHeight - 2 },
			{ x: 2, y: window.innerHeight - 2 },
			{ x: window.innerWidth - 2, y: 2 },
		];

		for (const at of corners) {
			const menu = await openMenu(generalRow(canvas), "general options", at);

			await waitFor(() => expectInsideViewport(menu));
			await closeWithEscape();
		}

		const menu = await openMenu(railItem(canvas), SPACE_MENU, corners[0]);

		await waitFor(() => expectInsideViewport(menu));
		await userEvent.keyboard("{End}");
		await expectHighlighted(menu, "Developer mode");
		await userEvent.keyboard("{ArrowRight}");

		const submenu = await screen.findByRole("menu", { name: "Developer mode" });

		await waitFor(() => expectInsideViewport(submenu));
		await closeWithEscape();
	},
};

const memberSpy = {
	viewProfile: fn(),
	roleChange: fn(),
	kick: fn(),
	ban: fn(),
	block: fn(),
	unblock: fn(),
	copyDid: fn(),
	showInExplorer: fn(),
};

const LONG_MEMBER_NAME =
	"Bartholomew Featherstonehaugh-Wrigglesworth the Third of the Northern Marsh";

const memberRoles = (): MemberMenuRole[] => {
	return [
		{
			id: "mods",
			name: "Moderators",
			color: "#c4a7ff",
			assigned: true,
			manageable: true,
		},
		{
			id: "artists",
			name: "Artists",
			color: "#ffd857",
			assigned: false,
			manageable: true,
		},
		{
			id: "night",
			name: "Night owls who stay up far too late sketching birds",
			color: "#76c4e5",
			assigned: false,
			manageable: true,
		},
		{
			id: "admins",
			name: "Admins",
			color: "#ff7a7a",
			assigned: false,
			manageable: false,
		},
	];
};

const MemberMenuDemo = (props: { moderator: boolean; blocked?: boolean }) => {
	const [roles, setRoles] = createSignal(memberRoles());
	const [blocked, setBlocked] = createSignal(props.blocked ?? false);

	return (
		<div class="min-h-screen bg-background p-8">
			<div class="w-60 rounded-surface bg-card p-2">
				<MemberContextMenu
					name={LONG_MEMBER_NAME}
					onViewProfile={memberSpy.viewProfile}
					roles={props.moderator ? roles() : undefined}
					onRoleChange={
						props.moderator
							? (id, assigned) => {
									memberSpy.roleChange(id, assigned);

									setRoles((current) =>
										current.map((role) =>
											role.id === id ? { ...role, assigned } : role,
										),
									);
								}
							: undefined
					}
					onKick={props.moderator ? memberSpy.kick : undefined}
					onBan={props.moderator ? memberSpy.ban : undefined}
					blocked={blocked()}
					onBlock={() => {
						memberSpy.block();
						setBlocked(true);
					}}
					onUnblock={() => {
						memberSpy.unblock();
						setBlocked(false);
					}}
					onCopyDid={memberSpy.copyDid}
					developerMode
					onShowInExplorer={memberSpy.showInExplorer}
				>
					<MemberRow
						name={LONG_MEMBER_NAME}
						seed="did:plc:bartholomew"
						presence="online"
						status="Counting herons by the reeds"
					/>
				</MemberContextMenu>
			</div>
		</div>
	);
};

const memberRow = (canvas: Canvas) => {
	return canvas
		.getAllByText(LONG_MEMBER_NAME)[0]
		?.closest("[data-member-row]") as Element;
};

const MEMBER_MENU = `${LONG_MEMBER_NAME} options`;

export const MemberMenu: Story = {
	render: () => <MemberMenuDemo moderator />,
	play: async ({ canvasElement }) => {
		for (const spy of Object.values(memberSpy)) spy.mockClear();

		const canvas = within(canvasElement);
		const menu = await openMenu(memberRow(canvas), MEMBER_MENU);

		await waitFor(() => expectInsideViewport(menu));
		await expectNoLayoutIssues(menu);

		await expect(itemNames(menu)).toEqual([
			"View profile",
			"Roles",
			`Kick ${LONG_MEMBER_NAME}`,
			`Ban ${LONG_MEMBER_NAME}`,
			`Block ${LONG_MEMBER_NAME}`,
			"Developer mode",
		]);

		for (const verb of ["Kick", "Ban", "Block"]) {
			const item = within(menu).getByRole("menuitem", {
				name: `${verb} ${LONG_MEMBER_NAME}`,
			});

			await expect(item).toHaveAttribute("data-tone", "destructive");

			const label = Array.from(item.querySelectorAll("span")).find((span) =>
				span.textContent?.startsWith(verb),
			) as HTMLElement;

			await expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);

			await expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(
				menu.getBoundingClientRect().right,
			);
		}

		await userEvent.hover(
			within(menu).getByRole("menuitem", { name: "Roles" }),
		);

		const submenu = await screen.findByRole("menu", { name: "Roles" });

		await waitFor(() => expectInsideViewport(submenu));
		await expectNoLayoutIssues(submenu);

		const artists = within(submenu).getByRole("menuitemcheckbox", {
			name: "Artists",
		});

		await expect(artists).toHaveAttribute("aria-checked", "false");
		await userEvent.click(artists);
		await expect(memberSpy.roleChange).toHaveBeenCalledWith("artists", true);

		await waitFor(() =>
			expect(
				within(screen.getByRole("menu", { name: "Roles" })).getByRole(
					"menuitemcheckbox",
					{ name: "Artists" },
				),
			).toHaveAttribute("aria-checked", "true"),
		);

		await expect(screen.getByRole("menu", { name: "Roles" })).toBe(submenu);

		await expect(
			within(submenu).getByRole("menuitemcheckbox", { name: "Admins" }),
		).toHaveAttribute("aria-disabled", "true");

		await closeWithEscape();

		const again = await openMenu(memberRow(canvas), MEMBER_MENU);

		await userEvent.click(
			within(again).getByRole("menuitem", {
				name: `Kick ${LONG_MEMBER_NAME}`,
			}),
		);

		await expect(memberSpy.kick).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

export const MemberMenuRegularMember: Story = {
	render: () => <MemberMenuDemo moderator={false} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const menu = await openMenu(memberRow(canvas), MEMBER_MENU);

		await expect(itemNames(menu)).toEqual([
			"View profile",
			`Block ${LONG_MEMBER_NAME}`,
			"Developer mode",
		]);

		await userEvent.hover(
			within(menu).getByRole("menuitem", { name: "Developer mode" }),
		);

		const submenu = await screen.findByRole("menu", { name: "Developer mode" });

		await waitFor(() => expectInsideViewport(submenu));
		await expectNoLayoutIssues(submenu);
		await expect(itemNames(submenu)).toEqual(["Copy DID", "Show on PDSls"]);
		memberSpy.copyDid.mockClear();

		await userEvent.click(
			within(submenu).getByRole("menuitem", { name: "Copy DID" }),
		);

		await expect(memberSpy.copyDid).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

export const MemberMenuBlock: Story = {
	render: () => <MemberMenuDemo moderator={false} />,
	play: async ({ canvasElement }) => {
		memberSpy.block.mockClear();
		memberSpy.unblock.mockClear();

		const canvas = within(canvasElement);
		const menu = await openMenu(memberRow(canvas), MEMBER_MENU);

		await userEvent.click(
			within(menu).getByRole("menuitem", {
				name: `Block ${LONG_MEMBER_NAME}`,
			}),
		);

		await expect(memberSpy.block).toHaveBeenCalledTimes(1);
		await waitForClosed();

		const again = await openMenu(memberRow(canvas), MEMBER_MENU);

		const unblock = within(again).getByRole("menuitem", {
			name: `Unblock ${LONG_MEMBER_NAME}`,
		});

		await expect(unblock).not.toHaveAttribute("data-tone", "destructive");
		await expectNoLayoutIssues(again);
		await userEvent.click(unblock);
		await expect(memberSpy.unblock).toHaveBeenCalledTimes(1);
		await waitForClosed();
	},
};

const threadSpy = {
	follow: fn(),
	leave: fn(),
	rename: fn(),
	move: fn(),
	close: fn(),
	lock: fn(),
	remove: fn(),
};

const LONG_THREAD_NAME =
	"Kingfisher sightings along the river path behind the old mill";

export const ThreadMenu: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ThreadContextMenu
				name={LONG_THREAD_NAME}
				onLeave={threadSpy.leave}
				muted={false}
				onMutedChange={() => {}}
				onMarkAsRead={() => {}}
				onCopyLink={() => {}}
				onRename={threadSpy.rename}
				onMove={threadSpy.move}
				onClosedChange={threadSpy.close}
				onLockedChange={threadSpy.lock}
				onDelete={threadSpy.remove}
			>
				<button type="button" class="w-64 truncate text-left">
					{LONG_THREAD_NAME}
				</button>
			</ThreadContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		for (const spy of Object.values(threadSpy)) spy.mockClear();

		const canvas = within(canvasElement);

		const menu = await openMenu(
			canvas.getByRole("button", { name: LONG_THREAD_NAME }),
			`${LONG_THREAD_NAME} options`,
		);

		await waitFor(() => expectInsideViewport(menu));
		await expectNoLayoutIssues(menu);

		await expect(itemNames(menu)).toEqual([
			"Mark as read",
			"Copy thread link",
			"Rename thread",
			"Move to channel",
			"Close thread",
			"Lock thread",
			"Leave thread",
			"Delete thread",
		]);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Delete thread" }),
		);

		await expect(threadSpy.remove).toHaveBeenCalledTimes(1);
	},
};

export const NotFollowingThreadMenu: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ThreadContextMenu
				name={LONG_THREAD_NAME}
				onFollow={threadSpy.follow}
				onMarkAsRead={() => {}}
				onCopyLink={() => {}}
			>
				<button type="button" class="w-64 truncate text-left">
					{LONG_THREAD_NAME}
				</button>
			</ThreadContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		for (const spy of Object.values(threadSpy)) spy.mockClear();

		const menu = await openMenu(
			within(canvasElement).getByRole("button", { name: LONG_THREAD_NAME }),
			`${LONG_THREAD_NAME} options`,
		);

		await waitFor(() => expectInsideViewport(menu));
		await expectNoLayoutIssues(menu);

		await expect(itemNames(menu)).toEqual([
			"Follow thread",
			"Mark as read",
			"Copy thread link",
		]);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Follow thread" }),
		);

		await expect(threadSpy.follow).toHaveBeenCalledTimes(1);
	},
};

export const ClosedLockedThreadMenu: Story = {
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ThreadContextMenu
				name={LONG_THREAD_NAME}
				onLeave={threadSpy.leave}
				onCopyLink={() => {}}
				closed
				onClosedChange={threadSpy.close}
				locked
				onLockedChange={threadSpy.lock}
			>
				<button type="button" class="w-64 truncate text-left">
					{LONG_THREAD_NAME}
				</button>
			</ThreadContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		for (const spy of Object.values(threadSpy)) spy.mockClear();

		const canvas = within(canvasElement);
		const target = canvas.getByRole("button", { name: LONG_THREAD_NAME });
		const menu = await openMenu(target, `${LONG_THREAD_NAME} options`);

		await waitFor(() => expectInsideViewport(menu));
		await expectNoLayoutIssues(menu);

		await expect(itemNames(menu)).toEqual([
			"Copy thread link",
			"Reopen thread",
			"Unlock thread",
			"Leave thread",
		]);

		await userEvent.click(
			within(menu).getByRole("menuitem", { name: "Reopen thread" }),
		);

		await expect(threadSpy.close).toHaveBeenCalledWith(false);

		const again = await openMenu(target, `${LONG_THREAD_NAME} options`);

		await userEvent.click(
			within(again).getByRole("menuitem", { name: "Unlock thread" }),
		);

		await expect(threadSpy.lock).toHaveBeenCalledWith(false);
	},
};

const onTargetClick = fn();
const onInnerButton = fn();

export const PressTargetCloses: Story = {
	name: "Press on the target closes",
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ContextMenu
				aria-label="Target options"
				menu={<MenuItem label="Copy" onSelect={onCopy} />}
			>
				<button
					type="button"
					data-testid="target"
					onClick={onTargetClick}
					class="flex h-40 w-full items-center justify-center rounded-surface border border-dashed border-border text-sm text-muted-foreground"
				>
					Right-click, then click here
				</button>
			</ContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onTargetClick.mockClear();
		onCopy.mockClear();

		const target = within(canvasElement).getByTestId("target");
		const menu = await openMenu(target, "Target options");

		await expectNoLayoutIssues(menu);
		await userEvent.click(target);

		await waitFor(() =>
			expect(screen.queryByRole("menu", { name: "Target options" })).toBeNull(),
		);

		await expect(onTargetClick).not.toHaveBeenCalled();
		await expect(onCopy).not.toHaveBeenCalled();
		await userEvent.click(target);
		await expect(onTargetClick).toHaveBeenCalledTimes(1);
		await openMenu(target, "Target options");
		await userEvent.click(canvasElement.firstElementChild as HTMLElement);

		await waitFor(() =>
			expect(screen.queryByRole("menu", { name: "Target options" })).toBeNull(),
		);
	},
};

export const ClickThroughWhileOpen: Story = {
	name: "Clicks on controls go through while open",
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<ContextMenu
				aria-label="Row options"
				clickThrough
				menu={<MenuItem label="Copy" onSelect={onCopy} />}
			>
				<div
					data-testid="row"
					class="flex h-40 w-full flex-col items-center justify-center gap-3 rounded-surface border border-dashed border-border text-sm text-muted-foreground"
				>
					Right-click this row, then press the button
					<button
						type="button"
						onClick={onInnerButton}
						class="rounded-control bg-card px-3 py-1.5 text-foreground"
					>
						Play
					</button>
				</div>
			</ContextMenu>
		</div>
	),
	play: async ({ canvasElement }) => {
		onInnerButton.mockClear();
		onCopy.mockClear();

		const canvas = within(canvasElement);
		const menu = await openMenu(canvas.getByTestId("row"), "Row options");

		await expectNoLayoutIssues(menu);
		await userEvent.click(canvas.getByRole("button", { name: "Play" }));
		await expect(onInnerButton).toHaveBeenCalledTimes(1);

		await waitFor(() =>
			expect(screen.queryByRole("menu", { name: "Row options" })).toBeNull(),
		);

		await userEvent.click(canvas.getByRole("button", { name: "Play" }));
		await expect(onInnerButton).toHaveBeenCalledTimes(2);
		await expect(onCopy).not.toHaveBeenCalled();
	},
};

const wheelOn = (element: Element) => {
	const event = new WheelEvent("wheel", {
		bubbles: true,
		cancelable: true,
		deltaY: 120,
	});

	element.dispatchEvent(event);

	return event.defaultPrevented;
};

export const ScrollLockedWhileOpen: Story = {
	name: "Scrolling is locked while open",
	render: () => (
		<div class="min-h-screen bg-background p-8">
			<div
				data-testid="scroller"
				class="h-64 overflow-y-auto rounded-surface border border-border"
			>
				<For each={Array.from({ length: 30 }, (_, index) => index + 1)}>
					{(index) => (
						<ContextMenu
							aria-label={`Message ${index} options`}
							menu={<MenuItem label="Copy" onSelect={onCopy} />}
						>
							<button
								type="button"
								data-testid={`message-${index}`}
								class="block w-full px-4 py-3 text-left text-base text-foreground"
							>
								Message {index}
							</button>
						</ContextMenu>
					)}
				</For>
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByTestId("message-2");

		await expect(wheelOn(row)).toBe(false);

		const menu = await openMenu(row, "Message 2 options");

		await expectNoLayoutIssues(menu);
		await waitFor(() => expect(wheelOn(row)).toBe(true));
		await closeWithEscape();
		await waitFor(() => expect(wheelOn(row)).toBe(false));
	},
};

export const OneMenuAtATime: Story = {
	name: "One menu at a time",
	render: () => {
		const [drawerOpen, setDrawerOpen] = createSignal(false);

		return (
			<div class="flex min-h-screen flex-col gap-4 bg-background p-8">
				<MessageContextMenu onReply={fn()} onCopyText={fn()} onDelete={fn()}>
					<div
						data-testid="first-message"
						class="rounded-control px-4 py-3 text-base hover:bg-card"
					>
						Right-click this message first.
					</div>
				</MessageContextMenu>
				<ThreadContextMenu
					name={LONG_THREAD_NAME}
					muted={false}
					onMarkAsRead={() => {}}
					onCopyLink={() => {}}
				>
					<button type="button" class="w-64 truncate text-left">
						{LONG_THREAD_NAME}
					</button>
				</ThreadContextMenu>
				<DropdownMenu
					platform="desktop"
					label="Sort options"
					trigger="Sort"
					triggerClass="w-fit rounded-control bg-card px-3 py-1.5"
					items={[
						{ kind: "item", label: "Newest first", onSelect: () => {} },
						{ kind: "item", label: "Oldest first", onSelect: () => {} },
					]}
				/>
				<MemberRow
					name="Ada Lovelace"
					variant="desktop"
					onMenu={() => setDrawerOpen(true)}
				/>
				<MenuDrawer
					open={drawerOpen()}
					onOpenChange={setDrawerOpen}
					label="Ada Lovelace options"
					items={[{ kind: "item", label: "Mention", onSelect: () => {} }]}
				/>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		const messageMenu = await openMenu(
			canvas.getByTestId("first-message"),
			"Message options",
		);

		await expectNoLayoutIssues(messageMenu);

		const threadMenu = await openMenu(
			canvas.getByRole("button", { name: LONG_THREAD_NAME }),
			`${LONG_THREAD_NAME} options`,
		);

		await waitFor(() =>
			expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1),
		);

		await expect(document.querySelector('[role="menu"]')).toBe(threadMenu);
		await expectNoLayoutIssues(threadMenu);
		await closeWithEscape();

		const reopened = await openMenu(
			canvas.getByTestId("first-message"),
			"Message options",
		);

		await waitFor(() =>
			expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1),
		);

		await expect(document.querySelector('[role="menu"]')).toBe(reopened);
		await closeWithEscape();
		await userEvent.click(canvas.getByRole("button", { name: "Sort options" }));

		const sortMenu = await screen.findByRole("menu", { name: "Sort options" });

		await expectNoLayoutIssues(sortMenu);
		await openMenu(canvas.getByTestId("first-message"), "Message options");

		await waitFor(() =>
			expect(screen.queryByRole("menu", { name: "Sort options" })).toBeNull(),
		);

		rightClick(canvasElement.querySelector("[data-member-row]") as HTMLElement);

		await waitFor(() =>
			expect(
				screen.queryByRole("menu", { name: "Message options" }),
			).toBeNull(),
		);

		const drawer = await screen.findByRole("dialog", {
			name: "Ada Lovelace options",
		});

		await expectNoLayoutIssues(drawer);
		await openMenu(canvas.getByTestId("first-message"), "Message options");

		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Ada Lovelace options" }),
			).toBeNull(),
		);

		await closeWithEscape();
	},
};
