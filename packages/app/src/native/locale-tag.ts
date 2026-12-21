import { type HourCycle, withHourCycle } from "@colibri-social/lib";

const FALLBACK_LOCALE = "en-GB";
const INTERFACE_LANGUAGE = "en";

const canonical = (locale: string | null | undefined) => {
	if (!locale) return undefined;

	try {
		return Intl.getCanonicalLocales(locale)[0];
	} catch {
		return undefined;
	}
};

const extensionsOf = (tag: string) => {
	const index = tag.indexOf("-u-");

	return index === -1 ? "" : tag.slice(index);
};

const regionHourCycle = (tag: string): HourCycle | undefined => {
	const cycle = new Intl.DateTimeFormat(tag, {
		hour: "numeric",
	}).resolvedOptions().hourCycle;

	if (!cycle) return undefined;

	return cycle === "h11" || cycle === "h12" ? "h12" : "h23";
};

const englishForRegion = (tag: string) => {
	const region = new Intl.Locale(tag).maximize().region;

	if (!region) return { tag: INTERFACE_LANGUAGE, supported: false };

	const candidate = `${INTERFACE_LANGUAGE}-${region}`;
	const resolved = new Intl.DateTimeFormat(candidate).resolvedOptions().locale;

	if (new Intl.Locale(resolved).region === region) {
		return { tag: candidate, supported: true };
	}

	return { tag: INTERFACE_LANGUAGE, supported: false };
};

export const buildLocaleTag = (
	locale: string | null | undefined,
	hour12?: boolean | null,
	fallback: string | undefined = globalThis.navigator?.language,
) => {
	const base = canonical(locale) ?? canonical(fallback) ?? FALLBACK_LOCALE;
	const english = englishForRegion(base);
	const tag = `${english.tag}${extensionsOf(base)}`;

	if (hour12 !== undefined && hour12 !== null) {
		return withHourCycle(tag, hour12 ? "h12" : "h23");
	}

	if (english.supported) return withHourCycle(tag, undefined);

	return withHourCycle(tag, regionHourCycle(base));
};
