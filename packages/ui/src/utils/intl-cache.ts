const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();
const relativeTimeFormats = new Map<string, Intl.RelativeTimeFormat>();

export const dateTimeFormat = (
	locale: string | undefined,
	options: Intl.DateTimeFormatOptions,
) => {
	const key = `${locale ?? ""}|${JSON.stringify(options)}`;
	const cached = dateTimeFormats.get(key);

	if (cached) return cached;

	const format = new Intl.DateTimeFormat(locale, options);

	dateTimeFormats.set(key, format);

	return format;
};

export const relativeTimeFormat = (
	locale: string | undefined,
	options: Intl.RelativeTimeFormatOptions,
) => {
	const key = `${locale ?? ""}|${JSON.stringify(options)}`;
	const cached = relativeTimeFormats.get(key);

	if (cached) return cached;

	const format = new Intl.RelativeTimeFormat(locale, options);

	relativeTimeFormats.set(key, format);

	return format;
};
