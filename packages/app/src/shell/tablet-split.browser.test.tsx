import "../app.css";
import { clearToasts } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext } from "../data/store";
import { Providers } from "../providers";
import { MobileShell } from "./MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 30));
	}
};

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	clearToasts();
	document.body.innerHTML = "";
});

const mount = (width: number, height: number) => {
	setLatency(0);
	history.replaceState(null, "", `/app/c/${HQ}`);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);
	const host = document.createElement("div");

	host.style.cssText = `position:fixed;top:0;left:0;width:${width}px;height:${height}px`;
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	const hq = source.world.spaces.find((space) => space.seed.key === "hq");

	const channel = hq?.channels.find(
		(entry) => entry.view.type === "social.colibri.beta.channel.text",
	)?.view;

	if (!channel) throw new Error("HQ needs a text channel");

	return { store, channel };
};

const stackElement = () => {
	return document.querySelector<HTMLElement>("[data-pane-stack]");
};

const pane = (index: number) => {
	return document.querySelector<HTMLElement>(`[data-pane-index="${index}"]`);
};

const visible = (element: Element | null | undefined) => {
	return !!element && (element as HTMLElement).checkVisibility();
};

const channelRow = (name: string) => {
	const base = pane(0);

	if (!base) return undefined;

	return Array.from(
		base.querySelectorAll<HTMLElement>("a, button, [role='link']"),
	).find((element) => element.textContent?.includes(name));
};

it("shows the list and the channel side by side on a tablet-width screen", async () => {
	const { store, channel } = mount(1024, 768);

	await until(() => !!store.communities.value());
	await until(() => stackElement()?.hasAttribute("data-split") ?? false);

	const baseBox = pane(0)?.getBoundingClientRect();

	expect(baseBox?.width).toBe(360);

	await until(() => !!channelRow(channel.name));
	channelRow(channel.name)?.click();
	await until(() => visible(pane(1)?.querySelector("[data-channel-header]")));

	const detail = pane(1) as HTMLElement;

	await until(() => Math.round(detail.getBoundingClientRect().left) === 360);

	const header = detail.querySelector("[data-channel-header]") as HTMLElement;

	expect(visible(pane(0))).toBe(true);

	const threads = Array.from(
		header.querySelectorAll<HTMLElement>("button"),
	).find((button) => button.getAttribute("aria-label")?.startsWith("Threads"));

	expect(visible(threads)).toBe(true);

	expect(
		header.querySelector("button[aria-label='Back to channels']"),
	).toBeNull();

	const sideTabs = document.querySelector(
		"[data-tab-bar-container][data-variant='side']",
	);

	const sideActions = document.querySelector("[data-side-actions]");

	expect(visible(sideTabs)).toBe(false);
	expect(visible(sideActions)).toBe(false);

	const tabBar = document.querySelector<HTMLElement>(
		"[data-tab-bar-container][data-variant='bar']",
	);

	expect(visible(tabBar)).toBe(true);
	expect(tabBar?.getBoundingClientRect().right).toBeLessThanOrEqual(360);
});

it("keeps a single pane on a phone-width screen", async () => {
	const { store } = mount(402, 874);

	await until(() => !!store.communities.value());
	await until(() => !!stackElement());

	expect(stackElement()?.hasAttribute("data-split")).toBe(false);
	expect(pane(0)?.getBoundingClientRect().width).toBe(402);
});
