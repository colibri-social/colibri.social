import { setTimeDatePreference } from "@colibri-social/ui";
import { createEffect } from "solid-js";
import { useData } from "../data/store";

export const TimeFormatSync = () => {
	const data = useData();

	createEffect(() => {
		const client = data.preferences.client();

		setTimeDatePreference({
			timeFormat: client.timeFormat,
			dateFormat: client.dateFormat,
		});
	});

	return null;
};
