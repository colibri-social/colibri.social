import tailwindcss from "@tailwindcss/vite";
import { playwright } from "@vitest/browser-playwright";
import solid from "vite-plugin-solid";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

const resetPageScale: BrowserCommand<[]> = async ({ page }) => {
	const session = await page.context().newCDPSession(page);

	await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
	await session.detach();
};

const serveOpaqueImage: BrowserCommand<[url: string, base64: string]> = async (
	{ page },
	url,
	base64,
) => {
	await page.context().route(url, (route) => {
		return route.request().resourceType() === "image"
			? route.fulfill({
					contentType: "image/png",
					body: Buffer.from(base64, "base64"),
				})
			: route.abort();
	});
};

export default defineConfig({
	test: {
		maxWorkers: process.env.CI ? 2 : undefined,
		projects: [
			{
				test: {
					name: "unit",
					include: ["src/**/*.test.ts"],
					environment: "node",
					setupFiles: ["src/test-setup-unit.ts"],
				},
			},
			{
				plugins: [solid(), tailwindcss()],
				resolve: { dedupe: ["solid-js"] },
				optimizeDeps: { exclude: ["@jsquash/webp"] },
				worker: { format: "es" },
				test: {
					name: "browser",
					retry: process.env.CI ? 2 : 0,
					include: ["src/**/*.browser.test.tsx"],
					setupFiles: ["src/test-setup.ts"],
					browser: {
						enabled: true,
						headless: true,
						commands: { resetPageScale, serveOpaqueImage },
						provider: playwright({
							// Set by the Nix dev shell. unset elsewhere = playwrights own browser
							launchOptions: {
								executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
							},
							contextOptions: {
								hasTouch: true,
								isMobile: true,
								viewport: { width: 402, height: 874 },
							},
						}),
						instances: [{ browser: "chromium" }],
					},
				},
			},
		],
	},
});
