export type HourCycle = "h12" | "h23";

const canonical = (tag: string) => {
	try {
		return Intl.getCanonicalLocales(tag)[0];
	} catch {
		return undefined;
	}
};

const withoutHourCycle = (tag: string) => {
	return tag
		.replace(/-hc-h(11|12|23|24)(?=-|$)/i, "")
		.replace(/-u(?=-[a-z0-9]-|$)/i, "");
};

export const withHourCycle = (tag: string, cycle: HourCycle | undefined) => {
	const base = withoutHourCycle(tag);

	if (!cycle) return base;

	const next = base.includes("-u-")
		? base.replace("-u-", `-u-hc-${cycle}-`)
		: `${base}-u-hc-${cycle}`;

	return canonical(next) ?? next;
};
