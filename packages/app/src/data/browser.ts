export type UserAgentData = { brands?: { brand: string }[] };

const currentUserAgent = (): string | undefined => {
	return typeof navigator === "undefined" ? undefined : navigator.userAgent;
};

const currentUserAgentData = (): UserAgentData | undefined => {
	return typeof navigator === "undefined"
		? undefined
		: (navigator as Navigator & { userAgentData?: UserAgentData })
				.userAgentData;
};

export const isChromium = (
	userAgent: string | undefined = currentUserAgent(),
	userAgentData: UserAgentData | undefined = currentUserAgentData(),
): boolean => {
	if (userAgentData?.brands) {
		return userAgentData.brands.some(({ brand }) => brand === "Chromium");
	}

	if (!userAgent || /\bFirefox\b/i.test(userAgent)) return false;

	return /\b(?:Chrome|Chromium|Edg|OPR)\b/i.test(userAgent);
};
