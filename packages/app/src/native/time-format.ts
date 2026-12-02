import { classifyThrown, createLogger } from "@colibri-social/lib";
import { setSystemLocale } from "@colibri-social/ui";
import { buildLocaleTag } from "./locale-tag";

type SystemTimeFormat = {
	locale?: string | null;
	hour12?: boolean | null;
};

const log = createLogger("time-format");

let reported = false;

const isTauri = () => {
	return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
};

const readNative = async (): Promise<SystemTimeFormat> => {
	const { invoke } = await import("@tauri-apps/api/core");

	return invoke<SystemTimeFormat>("system_time_format");
};

const refresh = async () => {
	if (!isTauri()) {
		setSystemLocale(buildLocaleTag(undefined));

		return;
	}

	try {
		const format = await readNative();

		setSystemLocale(buildLocaleTag(format.locale, format.hour12));
	} catch (thrown) {
		setSystemLocale(buildLocaleTag(undefined));

		if (reported) return;

		reported = true;

		log.warn("system time format unavailable", {
			code: classifyThrown(thrown, { method: "system_time_format" }).code,
		});
	}
};

export const installSystemTimeFormat = (): (() => void) => {
	const sync = () => {
		if (document.visibilityState !== "hidden") void refresh();
	};

	setSystemLocale(buildLocaleTag(undefined));
	void refresh();

	window.addEventListener("focus", sync);
	document.addEventListener("visibilitychange", sync);

	return () => {
		window.removeEventListener("focus", sync);
		document.removeEventListener("visibilitychange", sync);
	};
};
