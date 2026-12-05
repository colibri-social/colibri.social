import { createLogger } from "@colibri-social/lib";

type StartupMark =
	| "auth-start"
	| "shell"
	| "store-ready"
	| "first-channel-paint";

const PREFIX = "colibri:";

const log = createLogger("startup");
const reached = new Set<StartupMark>();

const timings = () => {
	const entries = performance
		.getEntriesByType("mark")
		.filter((entry) => entry.name.startsWith(PREFIX));

	return Object.fromEntries(
		entries.map((entry) => [
			entry.name.slice(PREFIX.length),
			Math.round(entry.startTime),
		]),
	);
};

export const markStartup = (mark: StartupMark) => {
	if (reached.has(mark) || typeof performance === "undefined") return;

	reached.add(mark);
	performance.mark(`${PREFIX}${mark}`);

	if (mark === "first-channel-paint") log.info("startup timings", timings());
};
