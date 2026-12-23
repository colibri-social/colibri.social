import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { Providers } from "./providers";

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	delete document.documentElement.dataset.appPlatform;
});

const root = () => {
	return document.documentElement.dataset.appPlatform;
};

it("keeps the root platform attribute in step with the viewport", async () => {
	await page.viewport(402, 874);

	const host = document.createElement("div");

	dispose = render(() => <Providers>{null}</Providers>, host);

	expect(root()).toBe("mobile");

	await page.viewport(1280, 800);
	await expect.poll(root).toBe("desktop");
});
