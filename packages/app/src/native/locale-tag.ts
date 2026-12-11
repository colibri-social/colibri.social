import { withHourCycle } from "@colibri-social/lib";

const FALLBACK_LOCALE = "en-GB";

const canonical = (locale: string | null | undefined) => {
	if (!locale) return undefined;

	try {
		return Intl.getCanonicalLocales(locale)[0];
	} catch {
		return undefined;
	}
};

export const buildLocaleTag = (
	locale: string | null | undefined,
	hour12?: boolean | null,
	fallback: string | undefined = globalThis.navigator?.language,
) => {
	const base = canonical(locale) ?? canonical(fallback) ?? FALLBACK_LOCALE;

	if (hour12 === undefined || hour12 === null) {
		return withHourCycle(base, undefined);
	}

	return withHourCycle(base, hour12 ? "h12" : "h23");
};
