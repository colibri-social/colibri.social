import type { LiveEnvironment } from "@colibri-social/sdk/live";

export const browserLiveEnvironment = (): LiveEnvironment | null => {
	if (typeof window === "undefined" || typeof document === "undefined") {
		return null;
	}

	return {
		onWake: (wake) => {
			const onVisible = () => {
				if (document.visibilityState === "visible") wake();
			};

			document.addEventListener("visibilitychange", onVisible);
			window.addEventListener("online", wake);
			window.addEventListener("focus", wake);

			return () => {
				document.removeEventListener("visibilitychange", onVisible);
				window.removeEventListener("online", wake);
				window.removeEventListener("focus", wake);
			};
		},
	};
};
