import { MonitorSmartphoneIcon } from "@solar-icons/solid/bold/monitor-smartphone";
import { MoonIcon } from "@solar-icons/solid/bold/moon";
import { SunIcon } from "@solar-icons/solid/bold/sun";
import { For, type JSX, Show } from "solid-js";
import { cx } from "../../utils/cx";
import {
	type DateFormatPreference,
	localeForTimeFormat,
	systemLocale,
	type TimeFormatPreference,
} from "../../utils/locale";
import { formatShortDateTime, formatShortTime } from "../../utils/time";
import { ListGroup, RadioRow, RadioRowGroup, ToggleRow } from "../List/List";
import type { ThemePreference } from "./types";

export type AppearanceSettingsProps = {
	theme: ThemePreference;
	onThemeChange: (theme: ThemePreference) => void;
	timeFormat: TimeFormatPreference;
	onTimeFormatChange: (format: TimeFormatPreference) => void;
	dateFormat: DateFormatPreference;
	onDateFormatChange: (format: DateFormatPreference) => void;
	messagePreviews: boolean;
	onMessagePreviewsChange: (show: boolean) => void;
	inboxAsModal?: boolean;
	onInboxAsModalChange?: (modal: boolean) => void;
	class?: string;
};

const THEMES: {
	value: ThemePreference;
	title: string;
	description?: string;
	icon: () => JSX.Element;
}[] = [
	{
		value: "system",
		title: "Match my device",
		description: "Switches between dark and light along with your device.",
		icon: () => <MonitorSmartphoneIcon />,
	},
	{ value: "dark", title: "Dark", icon: () => <MoonIcon /> },
	{ value: "light", title: "Light", icon: () => <SunIcon /> },
];

const isTheme = (value: string): value is ThemePreference => {
	return THEMES.some((theme) => theme.value === value);
};

const SAMPLE_DATE = new Date(2026, 10, 24, 14, 30);

const TIME_FORMATS: { value: TimeFormatPreference; title: string }[] = [
	{ value: "auto", title: "Auto" },
	{ value: "12h", title: "12-hour" },
	{ value: "24h", title: "24-hour" },
];

const DATE_FORMATS: { value: DateFormatPreference; title: string }[] = [
	{ value: "auto", title: "Auto" },
	{ value: "iso", title: "ISO 8601" },
	{ value: "dayFirst", title: "Day first" },
	{ value: "monthFirst", title: "Month first" },
];

const isTimeFormat = (value: string): value is TimeFormatPreference => {
	return TIME_FORMATS.some((format) => format.value === value);
};

const isDateFormat = (value: string): value is DateFormatPreference => {
	return DATE_FORMATS.some((format) => format.value === value);
};

const regional = (sample: string, auto: boolean) => {
	return auto ? `${APPEARANCE_SETTINGS_COPY.regional}: ${sample}` : sample;
};

const timeSample = (format: TimeFormatPreference) => {
	return regional(
		formatShortTime(SAMPLE_DATE, localeForTimeFormat(format)),
		format === "auto",
	);
};

const dateSample = (format: DateFormatPreference) => {
	return regional(
		formatShortDateTime(SAMPLE_DATE, systemLocale(), format),
		format === "auto",
	);
};

export const APPEARANCE_SETTINGS_COPY = {
	theme: "Theme",
	timeFormat: "Time format",
	dateFormat: "Date format",
	regional: "Regional format",
	previews: "Channels",
	messagePreviews: "Show message previews",
	messagePreviewsDescription:
		"Shows the latest message under each channel name.",
	inbox: "Inbox",
	inboxAsModal: "Open the Inbox in a large window",
	inboxAsModalDescription:
		"Shows the Inbox in the middle of the screen instead of next to the Inbox button.",
} as const;

export const AppearanceSettings = (props: AppearanceSettingsProps) => {
	return (
		<div
			data-appearance-settings=""
			class={cx("flex w-full min-w-0 flex-col gap-6", props.class)}
		>
			<RadioRowGroup
				label={APPEARANCE_SETTINGS_COPY.theme}
				value={props.theme}
				onChange={(value) => {
					if (isTheme(value)) props.onThemeChange(value);
				}}
			>
				<For each={THEMES}>
					{(theme) => (
						<RadioRow
							value={theme.value}
							icon={theme.icon()}
							title={theme.title}
							description={theme.description}
							keywords={["theme", "mode", "dark", "light"]}
						/>
					)}
				</For>
			</RadioRowGroup>
			<RadioRowGroup
				label={APPEARANCE_SETTINGS_COPY.timeFormat}
				value={props.timeFormat}
				onChange={(value) => {
					if (isTimeFormat(value)) props.onTimeFormatChange(value);
				}}
			>
				<For each={TIME_FORMATS}>
					{(format) => (
						<RadioRow
							value={format.value}
							title={format.title}
							description={timeSample(format.value)}
							keywords={["time", "clock", "12-hour", "24-hour", "format"]}
						/>
					)}
				</For>
			</RadioRowGroup>
			<RadioRowGroup
				label={APPEARANCE_SETTINGS_COPY.dateFormat}
				value={props.dateFormat}
				onChange={(value) => {
					if (isDateFormat(value)) props.onDateFormatChange(value);
				}}
			>
				<For each={DATE_FORMATS}>
					{(format) => (
						<RadioRow
							value={format.value}
							title={format.title}
							description={dateSample(format.value)}
							keywords={["date", "day", "month", "iso", "format"]}
						/>
					)}
				</For>
			</RadioRowGroup>
			<ListGroup label={APPEARANCE_SETTINGS_COPY.previews}>
				<ToggleRow
					title={APPEARANCE_SETTINGS_COPY.messagePreviews}
					description={APPEARANCE_SETTINGS_COPY.messagePreviewsDescription}
					checked={props.messagePreviews}
					onChange={props.onMessagePreviewsChange}
				/>
			</ListGroup>
			<Show when={props.onInboxAsModalChange}>
				{(onChange) => (
					<ListGroup label={APPEARANCE_SETTINGS_COPY.inbox}>
						<ToggleRow
							title={APPEARANCE_SETTINGS_COPY.inboxAsModal}
							description={APPEARANCE_SETTINGS_COPY.inboxAsModalDescription}
							checked={props.inboxAsModal ?? false}
							onChange={(modal) => onChange()(modal)}
						/>
					</ListGroup>
				)}
			</Show>
		</div>
	);
};
