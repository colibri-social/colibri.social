import { createEffect } from "solid-js";
import { useData } from "../data/store";
import { applyErrorReports } from "../sentry/opt-out";

export const ErrorReportsSync = () => {
	const data = useData();

	createEffect(() => {
		if (!data.preferences.loaded()) return;

		applyErrorReports(data.preferences.client().errorReports);
	});

	return null;
};
