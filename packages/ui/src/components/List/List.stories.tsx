import { AccessibilityIcon } from "@solar-icons/solid/bold/accessibility";
import { BellIcon } from "@solar-icons/solid/bold/bell";
import { ChatRoundDotsIcon } from "@solar-icons/solid/bold/chat-round-dots";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import { CrownIcon } from "@solar-icons/solid/bold/crown";
import { Logout2Icon } from "@solar-icons/solid/bold/logout-2";
import { SettingsIcon } from "@solar-icons/solid/bold/settings";
import { ShareIcon } from "@solar-icons/solid/bold/share";
import { ShieldCheckIcon } from "@solar-icons/solid/bold/shield-check";
import { VolumeLoudIcon } from "@solar-icons/solid/bold/volume-loud";
import { createSignal, For } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expectNoLayoutIssues } from "../../foundations/layout-test";
import { Avatar } from "../Avatar/Avatar";
import {
	CheckboxRow,
	DestructiveRow,
	ListGroup,
	NavRow,
	RadioRow,
	RadioRowGroup,
	SidebarNav,
	SidebarNavItem,
	SidebarNavSection,
	ToggleRow,
} from "./List";

const meta = {
	title: "Navigation/List",
	parameters: { viewport: { defaultViewport: "iphone" } },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

export const Settings: Story = {
	render: () => (
		<div class="flex w-full max-w-sm flex-col gap-6">
			<ListGroup label="Community">
				<NavRow icon={<SettingsIcon />} label="Overview" />
				<NavRow icon={<ShieldCheckIcon />} label="Roles" value="6 roles" />
				<NavRow
					icon={<BellIcon />}
					label="Notifications"
					value="Mentions only"
				/>
			</ListGroup>
			<ListGroup label="Support">
				<NavRow
					icon={<ChatRoundDotsIcon />}
					label="Send feedback"
					href="https://colibri.social"
					external
				/>
				<NavRow icon={<ShareIcon />} label="Share invite link" />
			</ListGroup>
			<ListGroup>
				<DestructiveRow label="Leave community" />
			</ListGroup>
		</div>
	),
};

const RowHeights = () => {
	return (
		<div class="flex w-full max-w-sm flex-col gap-6">
			<ListGroup label="Space">
				<NavRow icon={<SettingsIcon />} label="Overview" />
				<ToggleRow icon={<BellIcon />} title="Notifications" />
				<DestructiveRow icon={<Logout2Icon />} label="Leave Space" />
			</ListGroup>
			<RadioRowGroup label="Alerts" defaultValue="all">
				<RadioRow
					value="all"
					icon={<ChatRoundDotsIcon />}
					title="All messages"
				/>
			</RadioRowGroup>
		</div>
	);
};

const expectRowHeights = async (canvasElement: HTMLElement, height: number) => {
	const rows = canvasElement.querySelectorAll<HTMLElement>(".ripple");

	await expect(rows.length).toBe(4);

	for (const row of rows) {
		const style = getComputedStyle(row);

		const divider = Number.parseFloat(style.borderTopWidth);
		const padded = Number.parseFloat(style.paddingTop) > 0;
		const expected = padded ? height + divider : height;

		await expect(row.getBoundingClientRect().height).toBeCloseTo(expected, 0);
	}

	await expectNoLayoutIssues(canvasElement);
};

export const MobileRowHeights: Story = {
	parameters: { appPlatform: "mobile" },
	render: () => <RowHeights />,
	play: ({ canvasElement }) => expectRowHeights(canvasElement, 44),
};

export const DesktopRowHeights: Story = {
	parameters: { viewport: { defaultViewport: "desktop" } },
	render: () => <RowHeights />,
	play: ({ canvasElement }) => expectRowHeights(canvasElement, 40),
};

export const Toggles: Story = {
	render: () => (
		<div class="w-full max-w-sm">
			<ListGroup label="Privacy">
				<ToggleRow
					title="Private channel"
					description="Only selected members and roles can view this channel."
				/>
				<ToggleRow
					title="Stay in sync with Bluesky"
					description="Updates to your Bluesky profile will be mirrored to your Colibri profile."
					defaultChecked
				/>
				<ToggleRow title="Show read receipts" disabled />
			</ListGroup>
		</div>
	),
};

export const ToggleRowTextClick: Story = {
	render: () => (
		<div class="w-full max-w-sm">
			<ListGroup>
				<ToggleRow
					title="Private channel"
					description="Only selected members can view this channel."
				/>
			</ListGroup>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const input = canvas.getByRole("switch");

		await userEvent.click(canvas.getByText("Private channel"));
		await expect(input).toBeChecked();

		await userEvent.click(
			canvas.getByText("Only selected members can view this channel."),
		);

		await expect(input).not.toBeChecked();

		const row = canvas.getByText("Private channel").closest(".px-3");

		await userEvent.click(row as HTMLElement);
		await expect(input).toBeChecked();
	},
};

export const ToggleRowCallsOnChangeOnce: Story = {
	render: () => {
		const [calls, setCalls] = createSignal<boolean[]>([]);

		return (
			<div class="w-full max-w-sm">
				<ListGroup>
					<ToggleRow
						title="Private channel"
						onChange={(checked) => setCalls((list) => [...list, checked])}
					/>
				</ListGroup>
				<output data-testid="calls">{calls().join(",")}</output>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await userEvent.click(canvas.getByText("Private channel"));

		await waitFor(() =>
			expect(canvas.getByTestId("calls")).toHaveTextContent(/^true$/),
		);

		await userEvent.click(
			canvas.getByText("Private channel").closest(".px-3") as HTMLElement,
		);

		await waitFor(() =>
			expect(canvas.getByTestId("calls")).toHaveTextContent(/^true,false$/),
		);
	},
};

const channelTypes = [
	{
		value: "text",
		title: "Text",
		description: "Send messages, images, and links.",
		icon: <ChatSquareDotsIcon />,
	},
	{
		value: "voice",
		title: "Voice",
		description: "Talk together with voice and video.",
		icon: <VolumeLoudIcon />,
	},
];

export const Radios: Story = {
	render: () => (
		<div class="w-full max-w-sm">
			<RadioRowGroup label="Channel type" defaultValue="text">
				<For each={channelTypes}>
					{(type) => (
						<RadioRow
							value={type.value}
							title={type.title}
							description={type.description}
							icon={type.icon}
						/>
					)}
				</For>
			</RadioRowGroup>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const voice = canvas.getByRole("radio", { name: /Voice/ });

		await expect(voice).not.toBeChecked();

		await userEvent.click(
			canvas.getByText("Talk together with voice and video."),
		);

		await expect(voice).toBeChecked();

		const textRow = canvas.getByText("Text").closest(".px-3") as HTMLElement;

		await userEvent.click(textRow);
		await expect(canvas.getByRole("radio", { name: /Text/ })).toBeChecked();
	},
};

const members = [
	{ name: "Ada Lovelace", handle: "ada.bsky.social" },
	{ name: "Grace Hopper", handle: "grace.bsky.social" },
	{ name: "Alan Turing", handle: "alan.bsky.social" },
];

export const Checkboxes: Story = {
	render: () => (
		<div class="w-full max-w-sm">
			<ListGroup label="Members" count={members.length}>
				<For each={members}>
					{(member) => (
						<CheckboxRow
							label={member.name}
							value={member.handle}
							leading={<Avatar name={member.name} size="md" />}
						/>
					)}
				</For>
			</ListGroup>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const ada = canvas.getByRole("checkbox", { name: /Ada Lovelace/ });
		const row = ada.closest(".px-3") as HTMLElement;

		await userEvent.click(row);
		await expect(ada).toBeChecked();
		await userEvent.click(row.querySelector("label") as HTMLElement);
		await expect(ada).not.toBeChecked();
		await userEvent.click((ada.nextElementSibling as HTMLElement) ?? row);
		await expect(ada).toBeChecked();
	},
};

const sections = [
	{
		label: "Community",
		items: [
			{ id: "overview", label: "Overview", icon: <SettingsIcon /> },
			{ id: "roles", label: "Roles", icon: <ShieldCheckIcon /> },
			{ id: "boosts", label: "Boosts", icon: <CrownIcon /> },
		],
	},
	{
		label: "App",
		items: [
			{ id: "notifications", label: "Notifications", icon: <BellIcon /> },
			{
				id: "accessibility",
				label: "Accessibility",
				icon: <AccessibilityIcon />,
			},
		],
	},
];

export const Sidebar: Story = {
	render: () => {
		const [active, setActive] = createSignal("overview");

		return (
			<div class="w-64 rounded-surface bg-card p-4">
				<SidebarNav aria-label="Settings">
					<For each={sections}>
						{(section) => (
							<SidebarNavSection label={section.label}>
								<For each={section.items}>
									{(item) => (
										<SidebarNavItem
											label={item.label}
											icon={item.icon}
											active={active() === item.id}
											onClick={() => setActive(item.id)}
										/>
									)}
								</For>
							</SidebarNavSection>
						)}
					</For>
					<SidebarNavSection>
						<SidebarNavItem
							label="Help center"
							icon={<ChatRoundDotsIcon />}
							href="https://colibri.social"
							external
						/>
					</SidebarNavSection>
					<SidebarNavSection>
						<SidebarNavItem
							label="Log out"
							icon={<Logout2Icon />}
							tone="destructive"
						/>
					</SidebarNavSection>
				</SidebarNav>
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const overview = canvas.getByRole("button", { name: "Overview" });
		const roles = canvas.getByRole("button", { name: "Roles" });

		await expect(overview).toHaveAttribute("aria-current", "page");
		await expect(roles).not.toHaveAttribute("aria-current");
		await userEvent.click(roles);
		await expect(roles).toHaveAttribute("aria-current", "page");
		await expect(overview).not.toHaveAttribute("aria-current");
	},
};

export const PendingBadges: Story = {
	render: () => (
		<div class="flex w-full max-w-sm flex-col gap-6">
			<div data-frame="nav" class="w-full">
				<ListGroup>
					<NavRow
						icon={<SettingsIcon />}
						label="Manage a Space with a rather long name that truncates"
						badge={4}
					/>
					<NavRow icon={<ShieldCheckIcon />} label="Requests" badge={14} />
					<NavRow
						icon={<BellIcon />}
						label="Members"
						value="12"
						badge={1}
						badgeLabel="1 member waiting"
					/>
					<NavRow icon={<ShareIcon />} label="Invites" badge={0} />
				</ListGroup>
			</div>
			<div data-frame="sidebar" class="w-56 rounded-surface bg-card p-4">
				<SidebarNav aria-label="Space settings">
					<SidebarNavSection label="Space">
						<SidebarNavItem
							label="Join requests from people who want in"
							icon={<CrownIcon />}
							badge={2}
							active
						/>
						<SidebarNavItem
							label="Roles"
							icon={<ShieldCheckIcon />}
							badge={0}
						/>
					</SidebarNavSection>
				</SidebarNav>
			</div>
		</div>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const manage = canvas.getByRole("button", { name: /^Manage a Space/ });

		await expect(manage).toHaveAccessibleName(
			/^Manage a Space with a rather long name that truncates ?, 4 pending requests$/,
		);

		const label = manage.querySelector("[data-search-label]") as HTMLElement;

		await expect(label.scrollWidth).toBeGreaterThan(label.clientWidth);

		await expect(
			canvas.getByRole("button", { name: /^Requests/ }),
		).toHaveTextContent("9+");

		await expect(
			canvas.getByRole("button", { name: /^Members/ }),
		).toHaveAccessibleName(/^Members ?12 ?, 1 member waiting$/);

		await expect(
			canvas
				.getByRole("button", { name: "Invites" })
				.querySelector("[data-pending-badge]"),
		).toBeNull();

		const join = canvas.getByRole("button", { name: /^Join requests/ });

		await expect(join).toHaveAccessibleName(
			/^Join requests from people who want in ?, 2 pending requests$/,
		);

		const joinLabel = join.querySelector("[data-search-label]") as HTMLElement;

		await expect(joinLabel.scrollWidth).toBeGreaterThan(joinLabel.clientWidth);

		await expect(
			canvas
				.getByRole("button", { name: "Roles" })
				.querySelector("[data-pending-badge]"),
		).toBeNull();

		for (const frame of ["nav", "sidebar"]) {
			await expectNoLayoutIssues(
				canvasElement.querySelector(`[data-frame="${frame}"]`) as HTMLElement,
			);
		}
	},
};
