import { useGifAutoplay, useGifLoopLimit } from "@colibri-social/ui";
import { createRoot } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { cleanup, mountPage } from "../screens/settings/pages/page-test-kit";
import { MotionSync } from "./motion-sync";

afterEach(() => {
	cleanup();
	delete document.documentElement.dataset.reducedMotion;
	localStorage.removeItem("colibri:reduce-motion");
});

const root = () => {
	return document.documentElement.dataset.reducedMotion;
};

it("sets the root attribute for each reduce motion choice", async () => {
	const { store } = await mountPage(() => <MotionSync />);

	expect(root()).toBeUndefined();

	await store.preferences.setClient({ reduceMotion: "on" });
	await expect.poll(root).toBe("true");
	expect(localStorage.getItem("colibri:reduce-motion")).toBe("on");

	await store.preferences.setClient({ reduceMotion: "off" });
	await expect.poll(root).toBe("false");

	await store.preferences.setClient({ reduceMotion: undefined });
	await expect.poll(root).toBeUndefined();
	expect(localStorage.getItem("colibri:reduce-motion")).toBeNull();
});

it("hands the animated image setting to every image", async () => {
	const { store } = await mountPage(() => <MotionSync />);

	const [autoplay, loops] = createRoot(() => {
		return [useGifAutoplay(), useGifLoopLimit()] as const;
	});

	await store.preferences.setClient({ autoplayGifs: false });
	await expect.poll(autoplay).toBe(false);

	await store.preferences.setClient({
		autoplayGifs: undefined,
		gifLoopLimit: 3,
	});

	await expect.poll(autoplay).toBe(true);
	await expect.poll(loops).toBe(3);

	await store.preferences.setClient({ gifLoopLimit: undefined });
	await expect.poll(loops).toBeUndefined();
});
