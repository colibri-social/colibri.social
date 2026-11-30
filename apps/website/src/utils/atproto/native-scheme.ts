const nativeRedirectScheme = (): string => {
	return new URL(import.meta.env.SITE).hostname.split(".").reverse().join(".");
};

export const nativeRedirectUri = (): string => {
	return `${nativeRedirectScheme()}:/oauth/callback`;
};
