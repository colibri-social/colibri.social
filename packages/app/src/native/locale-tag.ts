const FALLBACK_LOCALE = "en-GB";

const canonical = (locale: string | null | undefined) => {
	if (!locale) return undefined;

	try {
		return Intl.getCanonicalLocales(locale)[0];
	} catch {
		return undefined;
	}
};

const withoutHourCycle = (tag: string) => {
	return tag
		.replace(/-hc-h(11|12|23|24)(?=-|$)/i, "")
		.replace(/-u(?=-[a-z0-9]-|$)/i, "");
};

export const buildLocaleTag = (
	locale: string | null | undefined,
	hour12?: boolean | null,
	fallback: string | undefined = globalThis.navigator?.language,
) => {
	const base = withoutHourCycle(
		canonical(locale) ?? canonical(fallback) ?? FALLBACK_LOCALE,
	);

	if (hour12 === undefined || hour12 === null) return base;

	const cycle = hour12 ? "h12" : "h23";

	const tag = base.includes("-u-")
		? base.replace("-u-", `-u-hc-${cycle}-`)
		: `${base}-u-hc-${cycle}`;

	return canonical(tag) ?? tag;
};
