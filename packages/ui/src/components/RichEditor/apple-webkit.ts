export const isAppleWebKit = (
	agent = typeof navigator === "undefined" ? "" : navigator.userAgent,
) => {
	return /AppleWebKit/i.test(agent) && !/Chrome|Chromium|Android/i.test(agent);
};
