import { type DateFormatChoice, withHourCycle } from "@colibri-social/lib";
import { createSignal } from "solid-js";

export type TimeFormatPreference = "auto" | "12h" | "24h";

export type DateFormatPreference = DateFormatChoice;

export type TimeDatePreference = {
	timeFormat: TimeFormatPreference;
	dateFormat: DateFormatPreference;
};

const HOUR_CYCLES = {
	auto: undefined,
	"12h": "h12",
	"24h": "h23",
} as const;

const [locale, setLocale] = createSignal<string | undefined>(undefined);

const [preference, setPreference] = createSignal<TimeDatePreference>({
	timeFormat: "auto",
	dateFormat: "auto",
});

export const localeForTimeFormat = (format: TimeFormatPreference) => {
	const tag = locale();
	const cycle = HOUR_CYCLES[format];

	if (!cycle) return tag;

	return withHourCycle(
		tag ?? new Intl.DateTimeFormat().resolvedOptions().locale,
		cycle,
	);
};

export const systemLocale = () => {
	return localeForTimeFormat(preference().timeFormat);
};

export const dateFormatPreference = () => {
	return preference().dateFormat;
};

export const setSystemLocale = (tag: string | undefined) => {
	setLocale(tag);
};

export const setTimeDatePreference = (next: TimeDatePreference) => {
	const current = preference();

	if (
		current.timeFormat === next.timeFormat &&
		current.dateFormat === next.dateFormat
	) {
		return;
	}

	setPreference(next);
};
