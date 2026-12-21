import { createSignal, type JSX, Show } from "solid-js";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { RecordContextMenu } from "../ContextMenu/RecordMenu";
import { ProfileContent, type ProfileRole } from "../Profile/ProfileContent";
import {
	type RichTextChannel,
	type RichTextLinkTarget,
	RichTextProvider,
	type RichTextResolvers,
} from "../RichText/context";
import { build, f } from "../RichText/fixtures";
import { RichTextRenderer } from "../RichText/RichText";
import { type SpaceRole, SpaceRoleList } from "../Roles/RoleList";
import { DeveloperNavSection } from "./DeveloperNavSection";
import { recordExplorerHref } from "./record-explorer-links";

const SPACE = "did:plc:hummingbirdclub";

const roleUri = (rkey: string) => {
	return `at://${SPACE}/social.colibri.beta.role/${rkey}`;
};

const CHANNEL_URI = `at:space/${SPACE}/social.colibri.beta.space.channel.text/general`;
const THREAD_URI = `at:space/${SPACE}/social.colibri.beta.space.channel.thread/spring`;
const MESSAGE_URI = `${CHANNEL_URI}/did:plc:lou/social.colibri.beta.message/3lmsg`;
const PACK_URI = "at://did:plc:lou/blue.moji.packs.pack/owls";
const TILE_URI = "at://did:plc:lou/ing.dasl.masl/garden";

const ROLES: Record<string, { rkey: string; name: string; color: string }> = {
	mods: { rkey: "mods", name: "Mods", color: "#3fbf7f" },
};

const CHANNELS: Record<string, RichTextChannel> = {
	general: { state: "ready", name: "general", uri: CHANNEL_URI },
};

const TARGETS: Record<string, RichTextLinkTarget> = {
	"https://colibri.social/c/general": {
		kind: "channel",
		channel: "general",
		uri: CHANNEL_URI,
	},
	"https://colibri.social/c/general/t/spring": {
		kind: "thread",
		channel: "general",
		thread: "spring",
		uri: THREAD_URI,
	},
	[MESSAGE_URI]: {
		kind: "message",
		space: SPACE,
		channel: "general",
		rkey: "3lmsg",
		href: "https://colibri.social/c/general/m/3lmsg",
		uri: MESSAGE_URI,
	},
	"https://colibri.social/packs/did:plc:lou/owls": {
		kind: "pack",
		did: "did:plc:lou",
		rkey: "owls",
		href: "https://colibri.social/packs/did:plc:lou/owls",
		name: "Night owls",
		uri: PACK_URI,
	},
	[TILE_URI]: {
		kind: "webtile",
		uri: TILE_URI,
		href: "https://appmosphe.re/@did:plc:lou/garden",
		name: "Garden",
	},
};

const MESSAGE = build([
	"Ping ",
	{ text: "@Mods", features: [f.role("mods")] },
	" in ",
	{ text: "#general", features: [f.channel("general")] },
	". Links: ",
	{ text: "channel", features: [f.link("https://colibri.social/c/general")] },
	", ",
	{
		text: "thread",
		features: [f.link("https://colibri.social/c/general/t/spring")],
	},
	", ",
	{ text: "message", features: [f.link(MESSAGE_URI)] },
	", ",
	{
		text: "pack",
		features: [f.link("https://colibri.social/packs/did:plc:lou/owls")],
	},
	" and ",
	{ text: "tile", features: [f.link(TILE_URI)] },
	".",
]);

const PROFILE_ROLES: ProfileRole[] = [
	{ name: "Mods", color: "#3fbf7f", uri: roleUri("mods") },
	{ name: "Artists", color: "#e07a5f", uri: roleUri("artists") },
];

const SPACE_ROLES: SpaceRole[] = [
	{ id: "owner", name: "Owner", color: "#ffd166", locked: true },
	{ id: "mods", name: "Mods", color: "#3fbf7f", memberCount: 4 },
	{ id: "artists", name: "Artists", color: "#e07a5f", memberCount: 12 },
];

const onCopyAtUri = fn().mockName("onCopyAtUri");
const onShowInExplorer = fn().mockName("onShowInExplorer");

type Args = { developerMode: boolean };

const Section = (props: { label: string; children: JSX.Element }) => {
	return (
		<section class="flex flex-col gap-2" aria-label={props.label}>
			<h2 class="m-0 text-sm font-semibold text-muted-foreground">
				{props.label}
			</h2>
			{props.children}
		</section>
	);
};

const RecordMenusDemo = (props: Args) => {
	const [last, setLast] = createSignal<string>();

	const menu = (uri: string, element: JSX.Element, inline = false) => {
		return (
			<RecordContextMenu
				label="Record developer options"
				disabled={!props.developerMode}
				class={inline ? "inline" : undefined}
				onCopyAtUri={() => {
					onCopyAtUri(uri);
					setLast(`Copied ${uri}`);
				}}
				onShowInExplorer={() => {
					onShowInExplorer(uri);
					setLast(`Opened ${recordExplorerHref(uri) ?? uri}`);
				}}
			>
				{element}
			</RecordContextMenu>
		);
	};

	const resolvers: RichTextResolvers = {
		platform: "desktop",
		role: (rkey) => ROLES[rkey],
		wrapRole: (role, chip) => menu(roleUri(role.rkey), chip, true),
		wrapRecord: (uri, chip) =>
			props.developerMode ? menu(uri, chip, true) : chip,
		channel: (channel) => CHANNELS[channel],
		linkTarget: (uri) => TARGETS[uri],
		onNavigate: (_href, event) => event.preventDefault(),
		onChannelOpen: (_channel, event) => event.preventDefault(),
		onExternalLink: () => {},
	};

	return (
		<div class="flex min-h-dvh flex-col gap-6 bg-background p-4 text-foreground">
			<Section label="Message chips">
				<RichTextProvider value={resolvers}>
					<div class="text-base leading-message">
						<RichTextRenderer value={MESSAGE} />
					</div>
				</RichTextProvider>
			</Section>
			<Section label="Profile roles">
				<div class="max-w-sm rounded-control bg-popover">
					<ProfileContent
						profile={{
							displayName: "Lou",
							handle: "lou.colibri.social",
							avatarSeed: "did:plc:lou",
							roles: PROFILE_ROLES,
							wrapRole: props.developerMode
								? (role, chip) => (role.uri ? menu(role.uri, chip) : chip)
								: undefined,
						}}
					/>
				</div>
			</Section>
			<Section label="Role management">
				<div class="max-w-sm">
					<SpaceRoleList
						roles={SPACE_ROLES}
						wrapRole={
							props.developerMode
								? (role, row) => menu(roleUri(role.id), row)
								: undefined
						}
					/>
				</div>
			</Section>
			<Section label="Role editor">
				<div class="max-w-60">
					<Show when={props.developerMode}>
						<DeveloperNavSection
							copyValue={roleUri("mods")}
							explorerHref={recordExplorerHref(roleUri("mods"))}
						/>
					</Show>
				</div>
			</Section>
			<p role="status" class="m-0 text-sm text-muted-foreground">
				{last() ?? "Right-click a chip or role to see its record menu."}
			</p>
		</div>
	);
};

const meta = {
	title: "Surfaces/Record menus",
	component: RecordMenusDemo,
	args: { developerMode: true },
	parameters: { viewport: { defaultViewport: "desktop" } },
} satisfies Meta<typeof RecordMenusDemo>;

export default meta;

type Story = StoryObj<typeof meta>;

const openMenu = async (target: Element) => {
	await userEvent.pointer({ keys: "[MouseRight]", target });

	return waitFor(() => screen.getByRole("menu"));
};

const expectRecordMenu = async (target: Element, uri: string) => {
	onCopyAtUri.mockClear();

	const menu = await openMenu(target);

	await expect(
		within(menu).getByRole("menuitem", { name: /Show on/ }),
	).toBeInTheDocument();

	await userEvent.click(
		within(menu).getByRole("menuitem", { name: "Copy AT-URI" }),
	);

	await expect(onCopyAtUri).toHaveBeenCalledWith(uri);

	await waitFor(() =>
		expect(screen.queryByRole("menu")).not.toBeInTheDocument(),
	);
};

const chip = (root: HTMLElement, selector: string) => {
	const element = root.querySelector(selector);

	if (!element) throw new Error(`Missing ${selector}`);

	return element;
};

export const DeveloperModeOn: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);

		await expectRecordMenu(
			chip(canvasElement, "[data-role='mods']"),
			roleUri("mods"),
		);

		await expectRecordMenu(
			chip(canvasElement, "[data-facet-type='pack']"),
			PACK_URI,
		);

		await expectRecordMenu(
			chip(canvasElement, "[data-facet-type='webtile']"),
			TILE_URI,
		);

		await expectRecordMenu(
			chip(canvasElement, "[data-facet-type='thread']"),
			THREAD_URI,
		);

		await expectRecordMenu(
			chip(canvasElement, "[data-facet-type='message']"),
			MESSAGE_URI,
		);

		await expectRecordMenu(
			canvas.getAllByText("Artists")[0],
			roleUri("artists"),
		);

		await expectRecordMenu(canvas.getAllByText("Owner")[0], roleUri("owner"));

		await expect(canvas.getByRole("link", { name: /Show on/ })).toHaveAttribute(
			"href",
			recordExplorerHref(roleUri("mods")),
		);
	},
};

export const DeveloperModeOff: Story = {
	args: { developerMode: false },
	play: async ({ canvasElement }) => {
		await userEvent.pointer({
			keys: "[MouseRight]",
			target: chip(canvasElement, "[data-facet-type='pack']"),
		});

		await expect(screen.queryByRole("menu")).not.toBeInTheDocument();
	},
};
