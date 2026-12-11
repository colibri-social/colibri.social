export type DateFormatChoice = "auto" | "iso" | "dayFirst" | "monthFirst";

export type DateTimeFormatFactory = (
	locale: string | undefined,
	options: Intl.DateTimeFormatOptions,
) => Intl.DateTimeFormat;

const NUMERIC_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
};

const createFormat: DateTimeFormatFactory = (locale, options) => {
	return new Intl.DateTimeFormat(locale, options);
};

const partOf = (
	parts: Intl.DateTimeFormatPart[],
	type: "year" | "month" | "day",
) => {
	return parts.find((part) => part.type === type)?.value ?? "";
};

export const formatNumericDate = (
	date: Date,
	locale: string | undefined,
	format: DateFormatChoice,
	factory: DateTimeFormatFactory = createFormat,
) => {
	if (format === "auto") {
		return factory(locale, { dateStyle: "short" }).format(date);
	}

	const parts = factory(locale, NUMERIC_DATE_OPTIONS).formatToParts(date);
	const year = partOf(parts, "year");
	const month = partOf(parts, "month");
	const day = partOf(parts, "day");

	if (format === "iso") return `${year}-${month}-${day}`;
	if (format === "dayFirst") return `${day}/${month}/${year}`;

	return `${month}/${day}/${year}`;
};

export const formatNumericDateTime = (
	date: Date,
	locale: string | undefined,
	format: DateFormatChoice,
	factory: DateTimeFormatFactory = createFormat,
) => {
	if (format === "auto") {
		return factory(locale, {
			dateStyle: "short",
			timeStyle: "short",
		}).format(date);
	}

	const day = formatNumericDate(date, locale, format, factory);
	const time = factory(locale, { timeStyle: "short" }).format(date);

	return `${day} ${time}`;
};
