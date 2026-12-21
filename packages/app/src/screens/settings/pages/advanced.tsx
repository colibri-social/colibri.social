import {
	AdvancedSettings,
	type RecordExplorerChoice,
	type ServerSection,
} from "@colibri-social/ui";
import { createResource, onCleanup } from "solid-js";
import { useAccountActions } from "../../../auth/account-actions";
import {
	appViewUrl,
	builtInAppViewUrl,
	restartWithAppView,
} from "../../../auth/appview";
import { customRecordExplorer } from "../../../data/custom-record-explorer";
import { reportAttribution } from "../../../data/report-attribution";
import { checkServer } from "../../../data/server-check";
import { useData } from "../../../data/store";
import { systemWindowControls } from "../../../data/system-window-controls";
import {
	checkForUpdates,
	restartToApply,
	updaterSupported,
	updateState,
} from "../../../native/updater";
import type { Platform } from "../../../screen/platform";
import { sentryAvailable } from "../../../sentry/opt-out";
import {
	DEFAULT_DESKTOP_SETTINGS,
	DESKTOP_SETTINGS_EVENT,
	type DesktopSettings,
	fixedFrame,
	isNativeShell,
	nativeWindow,
	resolveChromeMode,
} from "../../../shell/desktop/window-chrome";
import { useSettingsNav } from "../nav";

const appVersion = async () => {
	try {
		const { getVersion } = await import("@tauri-apps/api/app");

		return await getVersion();
	} catch {
		return undefined;
	}
};

const serverSection = (
	signOut: (() => Promise<void>) | undefined,
): ServerSection | undefined => {
	if (!signOut) return undefined;

	const switchTo = async (url: string | undefined) => {
		await signOut();
		restartWithAppView(url);
	};

	return {
		host: new URL(appViewUrl()).host,
		defaultHost: new URL(builtInAppViewUrl()).host,
		onCheck: checkServer,
		onSwitch: (url) => switchTo(url),
		onReset: () => switchTo(undefined),
	};
};

export default function AdvancedPage(props: { platform: Platform }) {
	const data = useData();
	const account = useAccountActions();
	const server = serverSection(account?.signOut);
	const nav = useSettingsNav();
	const [includeAccount, setIncludeAccount] = reportAttribution();
	const [systemControls, setSystemControls] = systemWindowControls();
	const [customExplorer, setCustomExplorer] = customRecordExplorer();

	const [desktopSettings, { mutate: setDesktopSettings }] = createResource(
		() => isNativeShell() || undefined,
		() => nativeWindow.getDesktopSettings(),
	);

	const stopListening = nativeWindow.listen<DesktopSettings>(
		DESKTOP_SETTINGS_EVENT,
		(settings) => setDesktopSettings(settings),
	);

	onCleanup(() => void stopListening.then((stop) => stop()));

	const changeRecordExplorer = (explorer: RecordExplorerChoice) => {
		if (explorer === "custom") {
			setCustomExplorer({ ...customExplorer(), enabled: true });

			return;
		}

		setCustomExplorer({ ...customExplorer(), enabled: false });

		void data.preferences.setClient({ recordExplorer: explorer });
	};

	const changeSystemControls = (enabled: boolean) => {
		setSystemControls(enabled);
		void nativeWindow.setSystemControls(enabled);
	};

	const changeCloseToTray = (enabled: boolean) => {
		const next = {
			...(desktopSettings() ?? DEFAULT_DESKTOP_SETTINGS),
			closeToTray: enabled,
		};

		setDesktopSettings(next);
		void nativeWindow.setDesktopSettings(next);
	};

	const [version] = createResource(
		() => updaterSupported() || undefined,
		appVersion,
	);

	const updates = () => {
		const current = version();

		if (!updaterSupported() || !current) return undefined;

		return {
			version: current,
			state: updateState(),
			onCheck: () => void checkForUpdates(),
			onRestart: () => void restartToApply(),
		};
	};

	return (
		<AdvancedSettings
			updates={updates()}
			server={server}
			developerMode={data.preferences.client().developerMode}
			onDeveloperModeChange={(enabled) =>
				void data.preferences.setClient({ developerMode: enabled })
			}
			recordExplorer={
				customExplorer().enabled
					? "custom"
					: data.preferences.client().recordExplorer
			}
			onRecordExplorerChange={changeRecordExplorer}
			customExplorerTemplate={customExplorer().template}
			onCustomExplorerTemplateSave={(template) =>
				setCustomExplorer({ ...customExplorer(), template })
			}
			platform={props.platform}
			errorReports={
				sentryAvailable() ? data.preferences.client().errorReports : undefined
			}
			onErrorReportsChange={(enabled) =>
				void data.preferences.setClient({ errorReports: enabled })
			}
			includeAccountInReports={includeAccount()}
			onIncludeAccountInReportsChange={setIncludeAccount}
			systemWindowControls={
				resolveChromeMode() === "none" || fixedFrame()
					? undefined
					: systemControls()
			}
			onSystemWindowControlsChange={changeSystemControls}
			closeToTray={desktopSettings()?.closeToTray}
			onCloseToTray={changeCloseToTray}
			onDeleteAccount={() => nav.open("deleteAccount")}
		/>
	);
}
