import {
	DOCUMENTATION_URL,
	FEEDBACK_URL,
	recordExplorerHref,
	SETTINGS_ENTRY_INFO,
	type SettingsEntries,
	type SettingsEntryId,
	toast,
} from "@colibri-social/ui";
import type { Component } from "solid-js";
import { Dynamic } from "solid-js/web";
import type { DataStore } from "../../data/store";
import { sellsThroughAppStore } from "../../native/app-store";
import { openExternalUrl } from "../../native/open-external";
import type { Platform } from "../../screen/platform";
import { ShortcutReference } from "../../shell/desktop/ShortcutReference";
import { accountPageOf } from "./account-page";
import type { SettingsNav, SettingsPageId } from "./nav";
import AccessibilityPage from "./pages/accessibility";
import AcknowledgementsPage from "./pages/acknowledgements";
import AdvancedPage from "./pages/advanced";
import AppearancePage from "./pages/appearance";
import BlockedUsersPage from "./pages/blocked-users";
import ChatPage from "./pages/chat";
import DebugInformationPage from "./pages/debug-information";
import DeleteAccountPage from "./pages/delete-account";
import EmojiPackPage from "./pages/emoji-pack";
import EmojiPacksPage from "./pages/emoji-packs";
import ExperimentsPage from "./pages/experiments";
import LogsPage from "./pages/logs";
import NotificationsPage from "./pages/notifications";
import SupportPage from "./pages/support";
import VoiceVideoPage from "./pages/voice-video";
import WhatsNewPage from "./pages/whats-new";

type PageProps = { platform: Platform };

type PageInfo = {
	title: string;
	entry?: SettingsEntryId;
	view?: Component<PageProps>;
};

export const SETTINGS_PAGES: Record<SettingsPageId, PageInfo> = {
	profile: { title: "Profile", entry: "profile" },
	emojiPacks: {
		title: SETTINGS_ENTRY_INFO.emojiPacks.label,
		entry: "emojiPacks",
		view: EmojiPacksPage,
	},
	emojiPack: {
		title: "Emoji Pack",
		entry: "emojiPacks",
		view: EmojiPackPage,
	},
	blockedUsers: {
		title: SETTINGS_ENTRY_INFO.blockedUsers.label,
		entry: "blockedUsers",
		view: BlockedUsersPage,
	},
	deleteAccount: {
		title: "Delete my Colibri data",
		entry: "advanced",
		view: DeleteAccountPage,
	},
	voiceVideo: {
		title: SETTINGS_ENTRY_INFO.voiceVideo.label,
		entry: "voiceVideo",
		view: VoiceVideoPage,
	},
	appearance: {
		title: SETTINGS_ENTRY_INFO.appearance.label,
		entry: "appearance",
		view: AppearancePage,
	},
	accessibility: {
		title: SETTINGS_ENTRY_INFO.accessibility.label,
		entry: "accessibility",
		view: AccessibilityPage,
	},
	shortcuts: {
		title: SETTINGS_ENTRY_INFO.shortcuts.label,
		entry: "shortcuts",
		view: () => <ShortcutReference />,
	},
	chat: {
		title: SETTINGS_ENTRY_INFO.chat.label,
		entry: "chat",
		view: ChatPage,
	},
	notifications: {
		title: SETTINGS_ENTRY_INFO.notifications.label,
		entry: "notifications",
		view: NotificationsPage,
	},
	advanced: {
		title: SETTINGS_ENTRY_INFO.advanced.label,
		entry: "advanced",
		view: AdvancedPage,
	},
	whatsNew: {
		title: SETTINGS_ENTRY_INFO.whatsNew.label,
		entry: "whatsNew",
		view: WhatsNewPage,
	},
	support: {
		title: SETTINGS_ENTRY_INFO.support.label,
		entry: "support",
		view: SupportPage,
	},
	acknowledgements: {
		title: SETTINGS_ENTRY_INFO.acknowledgements.label,
		entry: "acknowledgements",
		view: AcknowledgementsPage,
	},
	experiments: {
		title: SETTINGS_ENTRY_INFO.experiments.label,
		entry: "experiments",
		view: ExperimentsPage,
	},
	debugInfo: {
		title: SETTINGS_ENTRY_INFO.debugInfo.label,
		entry: "debugInfo",
		view: DebugInformationPage,
	},
	logs: {
		title: SETTINGS_ENTRY_INFO.logs.label,
		entry: "logs",
		view: LogsPage,
	},
};

export const SettingsPageView = (props: {
	page: SettingsPageId;
	platform: Platform;
}) => {
	return (
		<Dynamic
			component={SETTINGS_PAGES[props.page].view}
			platform={props.platform}
		/>
	);
};

const copyDidFailed = () => {
	return toast.error("Couldn't copy your DID", {
		description: "Give it another try.",
	});
};

export const settingsEntries = (
	data: DataStore,
	nav: SettingsNav,
	platform: Platform,
): SettingsEntries => {
	const page = (id: SettingsPageId) => {
		return { onSelect: () => nav.open(id) };
	};

	const external = (href: string) => {
		return {
			href,
			external: true,
			onSelect: () => openExternalUrl(href),
		};
	};

	const developer = data.preferences.client().developerMode;
	const accountPage = accountPageOf(data);

	return {
		profile: page("profile"),
		emojiPacks: page("emojiPacks"),
		...(accountPage ? { atmosphereAccount: external(accountPage) } : {}),
		blockedUsers: page("blockedUsers"),
		voiceVideo: page("voiceVideo"),
		appearance: page("appearance"),
		accessibility: page("accessibility"),
		...(platform === "desktop" ? { shortcuts: page("shortcuts") } : {}),
		chat: page("chat"),
		notifications: page("notifications"),
		advanced: page("advanced"),
		whatsNew: page("whatsNew"),
		feedback: external(FEEDBACK_URL),
		documentation: external(DOCUMENTATION_URL),
		...(sellsThroughAppStore() ? {} : { support: page("support") }),
		acknowledgements: page("acknowledgements"),
		experiments: page("experiments"),
		...(developer
			? {
					copyDid: {
						copyValue: data.viewer.did,
						onCopyFailed: copyDidFailed,
					},
					recordExplorer: external(recordExplorerHref(data.viewer.did)),
					debugInfo: page("debugInfo"),
					logs: page("logs"),
				}
			: {}),
	};
};
