import "../../../app.css";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createMockSource, setLatency } from "../../../data/mock/source";
import { createDataStore, DataContext } from "../../../data/store";
import { Providers } from "../../../providers";
import { DesktopShell } from "../../../shell/desktop/DesktopShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const DEV_PATH = `/app/c/${HQ}/social.colibri.beta.channel.text/dev`;

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	document.body.replaceChildren();
	history.replaceState(null, "", "/");
});

const reactedArticle = () => {
	return Array.from(document.querySelectorAll<HTMLElement>("article")).find(
		(entry) => !!entry.querySelector("[data-reaction]"),
	);
};

const reactionsDialog = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[role='dialog']"),
	).find(
		(dialog) =>
			document
				.getElementById(dialog.getAttribute("aria-labelledby") ?? "")
				?.textContent?.trim() === "Reactions",
	);
};

const profilePopover = () => {
	return document.querySelector<HTMLElement>("[data-profile-popover]");
};

const menuItemNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[role^='menuitem']"),
	).find((item) => item.textContent?.includes(name));
};

const openReactions = async (article: HTMLElement) => {
	const box = article.getBoundingClientRect();

	article.dispatchEvent(
		new MouseEvent("contextmenu", {
			bubbles: true,
			cancelable: true,
			button: 2,
			clientX: box.left + 40,
			clientY: box.top + 10,
		}),
	);

	await until(() => !!menuItemNamed("View reactions"));
	await userEvent.click(menuItemNamed("View reactions") as HTMLElement);

	await until(
		() => !!reactionsDialog()?.querySelector("[data-reactor] button"),
	);

	await wait(300);
};

it("opens reactor profiles over the reactions dialog and keeps it open", async () => {
	setLatency(0);
	await page.viewport(1440, 900);
	history.replaceState(null, "", DEV_PATH);

	const store = createDataStore(createMockSource({ live: false }));
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<DesktopShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await until(() => !!reactedArticle());
	await wait(400);

	await openReactions(reactedArticle() as HTMLElement);

	for (let attempt = 0; attempt < 3; attempt++) {
		const tabs = Array.from(
			reactionsDialog()?.querySelectorAll<HTMLElement>("[role='tab']") ?? [],
		);

		if (tabs.length > 1) {
			await userEvent.click(tabs[attempt % tabs.length] as HTMLElement);
			await wait(200);
		}

		const row = reactionsDialog()?.querySelector<HTMLElement>(
			"[data-reactor] button",
		);

		if (!row) throw new Error("reactor row missing");

		await userEvent.click(row);
		await until(() => !!profilePopover());
		await wait(400);

		expect(profilePopover()).toBeTruthy();
		expect(reactionsDialog()).toBeTruthy();

		await userEvent.keyboard("{Escape}");
		await until(() => !profilePopover());
		await wait(300);

		expect(reactionsDialog()).toBeTruthy();
	}
});
