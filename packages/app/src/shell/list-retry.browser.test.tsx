import "../app.css";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext, type DataStore } from "../data/store";
import { Providers } from "../providers";
import { DesktopShell } from "./desktop/DesktopShell";

type Source = ReturnType<typeof createMockSource>;

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const DEV_PATH = `/app/c/${HQ}/social.colibri.beta.channel.text/dev`;

let dispose: (() => void) | undefined;
let store: DataStore | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	store?.dispose();
	store = undefined;
	document.body.replaceChildren();
	history.replaceState(null, "", "/");
});

const mount = async (prepare: (source: Source) => void) => {
	setLatency(0);
	await page.viewport(1440, 900);
	history.replaceState(null, "", DEV_PATH);

	const source = createMockSource({ live: false });

	prepare(source);
	store = createDataStore(source);

	const data = store;
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={data}>
				<Providers>
					<DesktopShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);
};

const failing = <Args extends unknown[], Result>(
	original: (...args: Args) => Promise<Result>,
	outage: { down: boolean },
) => {
	return (...args: Args): Promise<Result> => {
		return outage.down
			? Promise.reject(new TypeError("Failed to fetch"))
			: original(...args);
	};
};

const retryButton = () => {
	return page.getByRole("button", { name: "Try again" }).first();
};

it("loads the members after retrying a failed member list", async () => {
	const outage = { down: true };

	await mount((source) => {
		source.listMembers = failing(source.listMembers, outage);
	});

	await expect.element(page.getByText("Members didn't load")).toBeVisible();
	outage.down = false;
	await userEvent.click(retryButton());

	await expect
		.poll(() => document.querySelectorAll("[data-member-row]").length)
		.toBeGreaterThan(0);

	expect(document.body.textContent).not.toContain("Members didn't load");
});

it("loads the channels after retrying a failed channel list", async () => {
	const outage = { down: true };

	await mount((source) => {
		source.listCategories = failing(source.listCategories, outage);
	});

	await expect.element(retryButton()).toBeVisible();
	outage.down = false;
	await userEvent.click(retryButton());

	await expect
		.poll(() => document.querySelectorAll("[data-error-state]").length)
		.toBe(0);
});
