import { formatNumericDate, formatNumericDateTime } from "@colibri-social/lib";
import { dateTimeFormat } from "./intl-cache";
import {
	type DateFormatPreference,
	dateFormatPreference,
	systemLocale,
} from "./locale";

export type TimeInput = Date | string | number;

const DAY_MS = 24 * 60 * 60 * 1000;

const toDate = (value: TimeInput) => {
	return value instanceof Date ? value : new Date(value);
};

const startOfDay = (date: Date) => {
	return new Date(
		date.getFullYear(),
		date.getMonth(),
		date.getDate(),
	).getTime();
};

export const isSameDay = (a: TimeInput, b: TimeInput) => {
	return startOfDay(toDate(a)) === startOfDay(toDate(b));
};

export const formatShortTime = (value: TimeInput, locale?: string) => {
	return dateTimeFormat(locale ?? systemLocale(), {
		timeStyle: "short",
	}).format(toDate(value));
};

export const formatShortDate = (
	value: TimeInput,
	locale?: string,
	format: DateFormatPreference = dateFormatPreference(),
) => {
	return formatNumericDate(
		toDate(value),
		locale ?? systemLocale(),
		format,
		dateTimeFormat,
	);
};

export const formatShortDateTime = (
	value: TimeInput,
	locale?: string,
	format: DateFormatPreference = dateFormatPreference(),
) => {
	return formatNumericDateTime(
		toDate(value),
		locale ?? systemLocale(),
		format,
		dateTimeFormat,
	);
};

export const formatMessageTime = (
	value: TimeInput,
	now: TimeInput = new Date(),
	locale?: string,
) => {
	const date = toDate(value);

	if (Number.isNaN(date.getTime())) return "";

	const reference = toDate(now);
	const time = formatShortTime(date, locale);
	const days = Math.round((startOfDay(reference) - startOfDay(date)) / DAY_MS);

	if (days === 0) return time;
	if (days === 1) return `Yesterday at ${time}`;

	return formatShortDateTime(date, locale);
};

export const formatFullTimestamp = (value: TimeInput, locale?: string) => {
	const date = toDate(value);

	if (Number.isNaN(date.getTime())) return "";

	return dateTimeFormat(locale ?? systemLocale(), {
		dateStyle: "full",
		timeStyle: "short",
	}).format(date);
};
