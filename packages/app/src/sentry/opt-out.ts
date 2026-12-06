import { isNativeShell } from "../auth/native";
import { errorReportsOnDevice } from "../data/error-reports";
import { initSentry, sentryActive, setReportsEnabled } from "./init";

export const sentryAvailable = () => {
	return import.meta.env.PROD && Boolean(import.meta.env.VITE_SENTRY_DSN);
};

const startClient = () => {
	initSentry({
		dsn: import.meta.env.VITE_SENTRY_DSN,
		release: import.meta.env.VITE_APP_VERSION,
	});
};

const syncNative = (enabled: boolean) => {
	if (!isNativeShell()) return;

	void import("@tauri-apps/api/core")
		.then(({ invoke }) => invoke("set_error_reports", { enabled }))
		.catch(() => undefined);
};

export const startSentry = () => {
	const [enabled] = errorReportsOnDevice();

	setReportsEnabled(enabled());

	if (enabled() && sentryAvailable()) startClient();
};

export const applyErrorReports = (enabled: boolean) => {
	const [, setOnDevice] = errorReportsOnDevice();

	setOnDevice(enabled);
	setReportsEnabled(enabled);
	syncNative(enabled);

	if (enabled && sentryAvailable() && !sentryActive()) startClient();
};
