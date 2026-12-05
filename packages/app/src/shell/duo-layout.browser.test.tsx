import "../app.css";
import { clearToasts } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext } from "../data/store";
import { Providers } from "../providers";
import { DISPLAY_GEOMETRY_EVENT } from "./display-geometry";
import { MobileShell } from "./MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 30));
	}
};

const geometry = (width: number, height: number, overrides: object = {}) => {
	return {
		width,
		height,
		creases: [],
		occlusions: [],
		corners: { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 },
		safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
		regularWidth: width >= 720,
		...overrides,
	};
};

const sendGeometry = (detail: object) => {
	window.dispatchEvent(new CustomEvent(DISPLAY_GEOMETRY_EVENT, { detail }));
};

let dispose: (() => void) | undefined;

afterEach(() => {
	sendGeometry(geometry(402, 874));
	dispose?.();
	dispose = undefined;
	delete window.__colibriDisplayGeometryLast;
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

const pane = (index: number) => {
	return document.querySelector<HTMLElement>(`[data-pane-index="${index}"]`);
};

const visible = (element: Element | null | undefined) => {
	return !!element && (element as HTMLElement).checkVisibility();
};

const openChannel = async (name: string) => {
	const row = () => {
		return Array.from(
			pane(0)?.querySelectorAll<HTMLElement>("a, button, [role='link']") ?? [],
		).find((element) => element.textContent?.includes(name));
	};

	await until(() => !!row());
	row()?.click();
	await until(() => visible(pane(1)?.querySelector("[data-channel-header]")));
};

it("slides the detail pane when the crease goes away", async () => {
	const { store, channel } = mount(951, 669);
	const crease = { x: 455, y: 0, width: 40, height: 669 };

	sendGeometry(geometry(951, 669, { creases: [crease] }));

	await until(() => !!store.communities.value());
	await until(() => pane(0)?.getBoundingClientRect().width === 455);
	await openChannel(channel.name);

	await until(
		() => Math.round(pane(1)?.getBoundingClientRect().left ?? 0) === 495,
	);

	sendGeometry(geometry(951, 669));

	const detail = pane(1) as HTMLElement;

	expect(detail.getAnimations().length).toBeGreaterThan(0);
	expect(pane(0)?.getBoundingClientRect().width).toBe(455);

	await until(() => pane(0)?.getBoundingClientRect().width === 360);
	await until(() => Math.round(detail.getBoundingClientRect().left) === 360);
});

it("pins the back button to the top of the side column", async () => {
	const { store, channel } = mount(402, 874);

	sendGeometry(
		geometry(402, 874, {
			safeArea: { top: 0, right: 84, bottom: 0, left: 0 },
			occlusions: [{ x: 318, y: 0, width: 84, height: 124 }],
		}),
	);

	await until(() => document.documentElement.hasAttribute("data-side-column"));
	await until(() => !!store.communities.value());
	await openChannel(channel.name);

	const header = pane(1)?.querySelector("[data-channel-header]") as HTMLElement;

	const headerBack = Array.from(header.querySelectorAll("button")).find(
		(button) => button.getAttribute("aria-label")?.startsWith("Back"),
	);

	expect(visible(headerBack)).toBe(false);

	await until(() =>
		Array.from(
			document.querySelectorAll<HTMLElement>("[data-side-actions] button"),
		).some(
			(button) =>
				button.getAttribute("aria-label")?.startsWith("Back") &&
				visible(button),
		),
	);

	const columnLabels = Array.from(
		document.querySelectorAll<HTMLElement>("[data-side-actions] button"),
	)
		.filter((button) => visible(button))
		.sort(
			(left, right) =>
				left.getBoundingClientRect().top - right.getBoundingClientRect().top,
		)
		.map((button) => button.getAttribute("aria-label") ?? "");

	expect(columnLabels.length).toBeGreaterThan(1);
	expect(columnLabels[0]?.startsWith("Back")).toBe(true);
});
