import {
	dateFormatPreference,
	setTimeDatePreference,
	systemLocale,
} from "@colibri-social/ui";
import { afterEach, expect, it } from "vitest";
import { cleanup, mountPage } from "../screens/settings/pages/page-test-kit";
import { TimeFormatSync } from "./time-format-sync";

afterEach(() => {
	cleanup();
	setTimeDatePreference({ timeFormat: "auto", dateFormat: "auto" });
});

it("hands the time and date format to every timestamp", async () => {
	const { store } = await mountPage(() => <TimeFormatSync />);

	expect(dateFormatPreference()).toBe("auto");

	await store.preferences.setClient({ timeFormat: "24h", dateFormat: "iso" });
	await expect.poll(dateFormatPreference).toBe("iso");
	expect(systemLocale()).toMatch(/-u-hc-h23$/);

	await store.preferences.setClient({ timeFormat: "12h" });
	await expect.poll(systemLocale).toMatch(/-u-hc-h12$/);

	await store.preferences.setClient({
		timeFormat: undefined,
		dateFormat: undefined,
	});

	await expect.poll(dateFormatPreference).toBe("auto");
	expect(systemLocale() ?? "").not.toMatch(/-hc-/);
});
