import { AppearanceSettings } from "@colibri-social/ui";
import { useData } from "../../../data/store";
import type { Platform } from "../../../screen/platform";

export default function AppearancePage(props: { platform: Platform }) {
	const data = useData();

	return (
		<AppearanceSettings
			theme={data.preferences.client().theme}
			onThemeChange={(theme) => void data.preferences.setClient({ theme })}
			timeFormat={data.preferences.client().timeFormat}
			onTimeFormatChange={(format) =>
				void data.preferences.setClient({
					timeFormat: format === "auto" ? undefined : format,
				})
			}
			dateFormat={data.preferences.client().dateFormat}
			onDateFormatChange={(format) =>
				void data.preferences.setClient({
					dateFormat: format === "auto" ? undefined : format,
				})
			}
			messagePreviews={data.preferences.client().messagePreviews}
			onMessagePreviewsChange={(show) =>
				void data.preferences.setClient({ messagePreviews: show })
			}
			inboxAsModal={data.preferences.client().inboxPresentation === "modal"}
			onInboxAsModalChange={
				props.platform === "desktop"
					? (modal) =>
							void data.preferences.setClient({
								inboxPresentation: modal ? "modal" : "popover",
							})
					: undefined
			}
		/>
	);
}
