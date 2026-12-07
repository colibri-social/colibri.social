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
