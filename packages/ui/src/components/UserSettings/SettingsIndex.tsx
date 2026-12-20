import { AccessibilityIcon } from "@solar-icons/solid/bold/accessibility";
import { BellIcon } from "@solar-icons/solid/bold/bell";
import { BugIcon } from "@solar-icons/solid/bold/bug";
import { ChatRoundDotsIcon } from "@solar-icons/solid/bold/chat-round-dots";
import { CheckCircleIcon } from "@solar-icons/solid/bold/check-circle";
import { CopyIcon } from "@solar-icons/solid/bold/copy";
import { DocumentTextIcon } from "@solar-icons/solid/bold/document-text";
import { HandHeartIcon } from "@solar-icons/solid/bold/hand-heart";
import { HandMoneyIcon } from "@solar-icons/solid/bold/hand-money";
import { KeyboardIcon } from "@solar-icons/solid/bold/keyboard";
import { LikeIcon } from "@solar-icons/solid/bold/like";
import { Logout2Icon } from "@solar-icons/solid/bold/logout-2";
import { Microphone2Icon } from "@solar-icons/solid/bold/microphone-2";
import { NotesIcon } from "@solar-icons/solid/bold/notes";
import { Palette2Icon } from "@solar-icons/solid/bold/palette-2";
import { SmileCircleIcon } from "@solar-icons/solid/bold/smile-circle";
import { StarsIcon } from "@solar-icons/solid/bold/stars";
import { TestTubeMinimalisticIcon } from "@solar-icons/solid/bold/test-tube-minimalistic";
import { Tuning2Icon } from "@solar-icons/solid/bold/tuning-2";
import { UserBlockIcon } from "@solar-icons/solid/bold/user-block";
import { UserIdIcon } from "@solar-icons/solid/bold/user-id";
import { createSignal, For, type JSX, Show } from "solid-js";
import { AtmosphereGlyph } from "../../icons/animated/brand";
import { cx } from "../../utils/cx";
import { createSlot } from "../../utils/slot";
import {
	RecordExplorerLogo,
	recordExplorerName,
} from "../DeveloperMode/record-explorer";
import {
	DestructiveRow,
	ListGroup,
	NavRow,
	SidebarNav,
	SidebarNavItem,
	SidebarNavSection,
} from "../List/List";
import { SettingsSearch, SettingsSearchEmpty } from "../List/settings-search";
import { createCopied } from "../SettingsPages/shared";
import { SearchField } from "../TextField/TextField";

export type SettingsEntryId =
	| "profile"
	| "emojiPacks"
	| "atmosphereAccount"
	| "blockedUsers"
	| "voiceVideo"
	| "appearance"
	| "accessibility"
	| "shortcuts"
	| "chat"
	| "notifications"
	| "advanced"
	| "whatsNew"
	| "feedback"
	| "documentation"
	| "support"
	| "acknowledgements"
	| "experiments"
	| "copyDid"
	| "recordExplorer"
	| "debugInfo"
	| "logs";

export type SettingsEntryAction = {
	onSelect?: () => void;
	copyValue?: string;
	onCopyFailed?: () => void;
	href?: string;
	external?: boolean;
};

export type SettingsEntries = Partial<
	Record<SettingsEntryId, SettingsEntryAction>
>;

type EntryInfo = {
	label: string;
	icon: () => JSX.Element;
	keywords?: readonly string[];
};

export const SETTINGS_ENTRY_INFO: Record<SettingsEntryId, EntryInfo> = {
	profile: {
		label: "Profile",
		icon: () => <UserIdIcon />,
		keywords: ["name", "picture", "avatar", "banner", "bio", "status"],
	},
	emojiPacks: {
		label: "My emoji packs",
		icon: () => <SmileCircleIcon />,
		keywords: ["emoji", "stickers"],
	},
	atmosphereAccount: {
		label: "My Atmosphere Account",
		icon: () => <AtmosphereGlyph />,
		keywords: ["password", "email", "handle"],
	},
	blockedUsers: {
		label: "Blocked users",
		icon: () => <UserBlockIcon />,
		keywords: ["block", "unblock", "privacy", "people"],
	},
	voiceVideo: {
		label: "Voice & video",
		icon: () => <Microphone2Icon />,
		keywords: ["microphone", "camera", "speaker", "audio", "call"],
	},
	appearance: {
		label: "Appearance",
		icon: () => <Palette2Icon />,
		keywords: ["theme", "dark", "light", "previews"],
	},
	accessibility: {
		label: "Accessibility",
		icon: () => <AccessibilityIcon />,
		keywords: [
			"motion",
			"animation",
			"GIF",
			"emoji",
			"autoplay",
			"haptics",
			"vibration",
		],
	},
	shortcuts: {
		label: "Keyboard shortcuts",
		icon: () => <KeyboardIcon />,
		keywords: ["hotkeys", "keybinds", "navigation"],
	},
	chat: {
		label: "Chat",
		icon: () => <ChatRoundDotsIcon />,
		keywords: [
			"links",
			"previews",
			"Bluesky",
			"gestures",
			"swipe",
			"double tap",
			"reaction",
		],
	},
	notifications: {
		label: "Notifications",
		icon: () => <BellIcon />,
		keywords: ["mentions", "replies", "alerts"],
	},
	advanced: {
		label: "Advanced",
		icon: () => <Tuning2Icon />,
		keywords: ["developer"],
	},
	whatsNew: {
		label: "What's new",
		icon: () => <StarsIcon />,
		keywords: ["updates", "changes", "release"],
	},
	feedback: {
		label: "Feedback",
		icon: () => <LikeIcon />,
		keywords: ["bug", "idea", "report"],
	},
	documentation: {
		label: "Documentation",
		icon: () => <NotesIcon />,
		keywords: ["help", "guide"],
	},
	support: {
		label: "Support Colibri",
		icon: () => <HandMoneyIcon />,
		keywords: ["donate"],
	},
	acknowledgements: {
		label: "Acknowledgements",
		icon: () => <HandHeartIcon />,
		keywords: ["credits", "open source", "licenses", "thanks"],
	},
	experiments: {
		label: "Experiments",
		icon: () => <TestTubeMinimalisticIcon />,
		keywords: ["beta", "preview"],
	},
	copyDid: { label: "Copy DID", icon: () => <CopyIcon /> },
	recordExplorer: {
		get label() {
			return `View account on ${recordExplorerName()}`;
		},
		icon: () => <RecordExplorerLogo />,
	},
	debugInfo: { label: "Debug information", icon: () => <BugIcon /> },
	logs: { label: "Logs", icon: () => <DocumentTextIcon /> },
};

type EntrySection = { label: string; entries: SettingsEntryId[] };

const ACCOUNT_SECTION = "Account";

const SECTIONS: EntrySection[] = [
	{
		label: ACCOUNT_SECTION,
		entries: ["profile", "emojiPacks", "atmosphereAccount", "blockedUsers"],
	},
	{
		label: "App settings",
		entries: [
			"voiceVideo",
			"appearance",
			"accessibility",
			"shortcuts",
			"chat",
			"notifications",
			"advanced",
		],
	},
	{
		label: "Other",
		entries: [
			"whatsNew",
			"feedback",
			"documentation",
			"support",
			"acknowledgements",
			"experiments",
		],
	},
];

const DEVELOPER_SECTION: EntrySection = {
	label: "Developer mode",
	entries: ["copyDid", "recordExplorer", "debugInfo", "logs"],
};

const LOG_OUT_LABEL = "Log out";

export type SettingsIndexVariant = "mobile" | "desktop";

export type SettingsIndexProps = {
	variant?: SettingsIndexVariant;
	entries: SettingsEntries;
	active?: SettingsEntryId;
	onLogOut?: () => void;
	header?: JSX.Element;
	accountNotice?: JSX.Element;
	query?: string;
	defaultQuery?: string;
	onQueryChange?: (query: string) => void;
	class?: string;
};

export const SettingsIndex = (props: SettingsIndexProps) => {
	const header = createSlot(() => props.header);
	const accountNotice = createSlot(() => props.accountNotice);

	const [internalQuery, setInternalQuery] = createSignal(
		props.defaultQuery ?? "",
	);

	const query = () => {
		return props.query ?? internalQuery();
	};

	const setQuery = (next: string) => {
		setInternalQuery(next);
		props.onQueryChange?.(next);
	};

	const desktop = () => {
		return props.variant === "desktop";
	};

	const noticeAfter = (section: EntrySection) => {
		return (
			section.label === ACCOUNT_SECTION &&
			accountNotice.has() &&
			query().trim() === ""
		);
	};

	const present = (section: EntrySection) => {
		return section.entries.filter((id) => props.entries[id]);
	};

	const visible = (list: EntrySection[]) => {
		return list
			.map((section) => ({ label: section.label, entries: present(section) }))
			.filter((section) => section.entries.length > 0);
	};

	const mainSections = () => {
		return visible(SECTIONS);
	};

	const developerSections = () => {
		return visible([DEVELOPER_SECTION]);
	};

	const { copied, copy } = createCopied();
	const [copiedId, setCopiedId] = createSignal<SettingsEntryId>();

	const select = (id: SettingsEntryId) => {
		return (event?: MouseEvent) => {
			const entry = props.entries[id];

			if (entry?.href && entry.onSelect) event?.preventDefault();

			if (entry?.copyValue === undefined) {
				entry?.onSelect?.();

				return;
			}

			const anchor = event?.currentTarget as HTMLElement;

			setCopiedId(id);

			void copy(entry.copyValue, anchor).then((done) => {
				if (!done) entry.onCopyFailed?.();
			});
		};
	};

	const icon = (id: SettingsEntryId) => {
		return copied() && copiedId() === id ? (
			<CheckCircleIcon class="text-success" />
		) : (
			SETTINGS_ENTRY_INFO[id].icon()
		);
	};

	return (
		<SettingsSearch query={query()}>
			<div
				data-settings-index={desktop() ? "desktop" : "mobile"}
				class={cx(
					"flex w-full min-w-0 flex-col",
					desktop() ? "gap-4" : "gap-6",
					props.class,
				)}
			>
				<Show when={header.has()}>{header()}</Show>
				<SearchField
					value={query()}
					onChange={setQuery}
					placeholder="Search settings"
					aria-label="Search settings"
					clearLabel="Clear search"
				/>
				<Show
					when={desktop()}
					fallback={
						<>
							<For each={mainSections()}>
								{(section) => (
									<>
										<MobileSection
											section={section}
											entries={props.entries}
											select={select}
											icon={icon}
										/>
										<Show when={noticeAfter(section)}>{accountNotice()}</Show>
									</>
								)}
							</For>
							<Show when={props.onLogOut}>
								{(onLogOut) => (
									<ListGroup>
										<DestructiveRow
											icon={<Logout2Icon />}
											label={LOG_OUT_LABEL}
											keywords={["sign out"]}
											onClick={() => onLogOut()()}
										/>
									</ListGroup>
								)}
							</Show>
							<For each={developerSections()}>
								{(section) => (
									<MobileSection
										section={section}
										entries={props.entries}
										select={select}
										icon={icon}
									/>
								)}
							</For>
						</>
					}
				>
					<SidebarNav aria-label="Settings">
						<For each={mainSections()}>
							{(section) => (
								<>
									<DesktopSection
										section={section}
										entries={props.entries}
										active={props.active}
										select={select}
										icon={icon}
									/>
									<Show when={noticeAfter(section)}>{accountNotice()}</Show>
								</>
							)}
						</For>
						<Show when={props.onLogOut}>
							{(onLogOut) => (
								<SidebarNavSection>
									<SidebarNavItem
										icon={<Logout2Icon />}
										label={LOG_OUT_LABEL}
										keywords={["sign out"]}
										tone="destructive"
										onClick={() => onLogOut()()}
									/>
								</SidebarNavSection>
							)}
						</Show>
						<For each={developerSections()}>
							{(section) => (
								<DesktopSection
									section={section}
									entries={props.entries}
									active={props.active}
									select={select}
									icon={icon}
								/>
							)}
						</For>
					</SidebarNav>
				</Show>
				<SettingsSearchEmpty />
				<span aria-live="polite" class="sr-only">
					{copied() ? "Copied" : ""}
				</span>
			</div>
		</SettingsSearch>
	);
};

const MobileSection = (props: {
	section: { label: string; entries: SettingsEntryId[] };
	entries: SettingsEntries;
	select: (id: SettingsEntryId) => (event?: MouseEvent) => void;
	icon: (id: SettingsEntryId) => JSX.Element;
}) => {
	return (
		<ListGroup label={props.section.label}>
			<For each={props.section.entries}>
				{(id) => (
					<NavRow
						icon={props.icon(id)}
						label={SETTINGS_ENTRY_INFO[id].label}
						keywords={SETTINGS_ENTRY_INFO[id].keywords}
						href={props.entries[id]?.href}
						external={props.entries[id]?.external}
						onClick={props.select(id)}
					/>
				)}
			</For>
		</ListGroup>
	);
};

const DesktopSection = (props: {
	section: { label: string; entries: SettingsEntryId[] };
	entries: SettingsEntries;
	active?: SettingsEntryId;
	select: (id: SettingsEntryId) => (event?: MouseEvent) => void;
	icon: (id: SettingsEntryId) => JSX.Element;
}) => {
	return (
		<SidebarNavSection label={props.section.label}>
			<For each={props.section.entries}>
				{(id) => (
					<SidebarNavItem
						icon={props.icon(id)}
						label={SETTINGS_ENTRY_INFO[id].label}
						keywords={SETTINGS_ENTRY_INFO[id].keywords}
						href={props.entries[id]?.href}
						external={props.entries[id]?.external}
						active={props.active === id}
						onClick={props.select(id)}
					/>
				)}
			</For>
		</SidebarNavSection>
	);
};
