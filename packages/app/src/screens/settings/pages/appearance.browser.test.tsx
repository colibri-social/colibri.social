import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import AppearancePage from "./appearance";
import { cleanup, mountPage } from "./page-test-kit";

afterEach(cleanup);

it("leaves haptics to the Accessibility page", async () => {
	await mountPage(() => <AppearancePage platform="mobile" />);
	await expect.element(page.getByText("Show message previews")).toBeVisible();
	expect(document.body.textContent).not.toContain("Haptics");
});

it("stores the time and date format", async () => {
	const { store } = await mountPage(() => (
		<AppearancePage platform="desktop" />
	));

	await page.getByText("24-hour", { exact: true }).click();
	await page.getByText("ISO 8601", { exact: true }).click();

	await expect.poll(() => store.preferences.client().timeFormat).toBe("24h");
	await expect.poll(() => store.preferences.client().dateFormat).toBe("iso");

	await page.getByText("Auto", { exact: true }).first().click();

	await expect.poll(() => store.preferences.client().timeFormat).toBe("auto");
});
