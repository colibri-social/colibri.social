import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { hapticsSetting } from "../../../data/haptics-setting";
import AccessibilityPage from "./accessibility";
import { cleanup, mountPage } from "./page-test-kit";

const system = vi.hoisted(() => ({ available: false }));

vi.mock("../../../native/haptics-system", async (original) => {
	return {
		...(await original<typeof import("../../../native/haptics-system")>()),
		hapticsAvailable: () => system.available,
	};
});

afterEach(() => {
	cleanup();
	system.available = false;
	hapticsSetting()[1](true);
});

it("syncs the reduce motion choice", async () => {
	const { store } = await mountPage(() => (
		<AccessibilityPage platform="mobile" />
	));

	await expect
		.element(page.getByRole("radio", { name: /Match my device/ }))
		.toBeChecked();

	await userEvent.click(page.getByText("Reduce motion", { exact: true }));
	await expect.poll(() => store.preferences.client().reduceMotion).toBe("on");
	await userEvent.click(page.getByText("Show all motion"));
	await expect.poll(() => store.preferences.client().reduceMotion).toBe("off");
	await userEvent.click(page.getByText("Match my device"));

	await expect
		.poll(() => store.preferences.client().reduceMotion)
		.toBe("system");
});

it("syncs how many times animated images play", async () => {
	const { store } = await mountPage(() => (
		<AccessibilityPage platform="desktop" />
	));

	const trigger = page.getByRole("button", { name: /Play animated images/ });

	await expect.element(trigger).toMatchTextContent("Keep playing");
	await userEvent.click(trigger);
	await userEvent.click(page.getByRole("option", { name: "Play once" }));
	await expect.poll(() => store.preferences.client().gifLoopLimit).toBe(1);
	await userEvent.click(trigger);
	await userEvent.click(page.getByRole("option", { name: "Keep playing" }));

	await expect
		.poll(() => store.preferences.client().gifLoopLimit)
		.toBeUndefined();
});

it("syncs whether animated images play on their own", async () => {
	const { store } = await mountPage(() => (
		<AccessibilityPage platform="desktop" />
	));

	const trigger = page.getByRole("button", { name: /Play animated images/ });

	await userEvent.click(trigger);

	await userEvent.click(
		page.getByRole("option", { name: "Don't play automatically" }),
	);

	await expect.poll(() => store.preferences.client().autoplayGifs).toBe(false);
	await expect.element(trigger).toMatchTextContent("Don't play automatically");
	await userEvent.click(trigger);
	await userEvent.click(page.getByRole("option", { name: "Play 2 times" }));
	await expect.poll(() => store.preferences.client().autoplayGifs).toBe(true);
	await expect.poll(() => store.preferences.client().gifLoopLimit).toBe(2);
});

it("hides haptics where nothing can vibrate", async () => {
	await mountPage(() => <AccessibilityPage platform="mobile" />);
	await expect.element(page.getByText("Match my device")).toBeVisible();
	expect(document.body.textContent).not.toContain("Haptics");
});

it("turns haptics off for this device", async () => {
	system.available = true;
	await mountPage(() => <AccessibilityPage platform="mobile" />);

	const toggle = page.getByRole("switch", { name: /Haptics/ });

	await expect.element(toggle).toBeChecked();
	await userEvent.click(page.getByText("Haptics", { exact: true }));
	await expect.element(toggle).not.toBeChecked();
	expect(hapticsSetting()[0]()).toBe(false);
	expect(localStorage.getItem("colibri:haptics")).toBe("false");
});
