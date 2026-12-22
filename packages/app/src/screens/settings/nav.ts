import { createContext, useContext } from "solid-js";
import type { Platform } from "../../screen/platform";

const SETTINGS_PAGE_IDS = [
	"profile",
	"emojiPacks",
	"emojiPack",
	"blockedUsers",
	"deleteAccount",
	"voiceVideo",
	"appearance",
	"accessibility",
	"shortcuts",
	"chat",
	"notifications",
	"advanced",
	"whatsNew",
	"support",
	"acknowledgements",
	"experiments",
	"debugInfo",
	"logs",
] as const;

export type SettingsPageId = (typeof SETTINGS_PAGE_IDS)[number];

const isSettingsPage = (page: unknown): page is SettingsPageId => {
	return (SETTINGS_PAGE_IDS as readonly unknown[]).includes(page);
};

export type SettingsNav = {
	open: (page: SettingsPageId) => void;
	back: () => void;
};

export const SettingsNavContext = createContext<SettingsNav>();

export const useSettingsNav = () => {
	const nav = useContext(SettingsNavContext);

	if (!nav) throw new Error("useSettingsNav needs a SettingsNavContext");

	return nav;
};

export const settingsPage = (
	page: unknown,
	platform: Platform,
): SettingsPageId => {
	if (platform === "mobile" && page === "shortcuts") return "profile";

	return isSettingsPage(page) ? page : "profile";
};
