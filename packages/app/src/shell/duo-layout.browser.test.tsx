import "../app.css";
import { clearToasts } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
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

const surfaceColor = (className: string) => {
	const probe = document.createElement("div");

	probe.className = className;
	document.body.append(probe);

	const color = getComputedStyle(probe).backgroundColor;

	probe.remove();

	return color;
};

const sendGeometry = (detail: object) => {
	window.dispatchEvent(new CustomEvent(DISPLAY_GEOMETRY_EVENT, { detail }));
};

let dispose: (() => void) | undefined;

afterEach(() => {
	document.documentElement.style.removeProperty("--safe-area-right");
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

const sideColumnGeometry = () => {
	return geometry(402, 874, {
		safeArea: { top: 0, right: 84, bottom: 0, left: 0 },
		occlusions: [{ x: 318, y: 0, width: 84, height: 124 }],
	});
};

it("keeps pane content out of the side column", async () => {
	document.documentElement.style.setProperty("--safe-area-right", "84px");

	const { store, channel } = mount(402, 874);

	sendGeometry(sideColumnGeometry());

	await until(() => document.documentElement.hasAttribute("data-side-column"));
	await until(() => !!store.communities.value());
	await openChannel(channel.name);
	await until(() => pane(1)?.style.transform === "");

	for (const index of [0, 1]) {
		const box = pane(index)?.querySelector<HTMLElement>(
			":scope > div:last-child",
		);

		const content = box?.firstElementChild as HTMLElement;

		expect(getComputedStyle(box as HTMLElement).paddingRight).toBe("84px");
		expect(Math.round(content.getBoundingClientRect().right)).toBe(318);

		expect(
			getComputedStyle(content).getPropertyValue("--safe-area-right"),
		).toBe("0px");
	}
});

it("runs the composer under the side column to the screen edge", async () => {
	document.documentElement.style.setProperty("--safe-area-right", "84px");

	const { store, channel } = mount(402, 874);

	sendGeometry(sideColumnGeometry());

	await until(() => document.documentElement.hasAttribute("data-side-column"));
	await until(() => !!store.communities.value());
	await openChannel(channel.name);
	await until(() => pane(1)?.style.transform === "");

	const composer = pane(1)?.querySelector<HTMLElement>("[data-composer]");
	const box = composer?.querySelector<HTMLElement>("[data-composer-box]");

	await until(() => !!box);

	const right = box?.getBoundingClientRect().right ?? 0;
	const left = box?.getBoundingClientRect().left ?? 0;

	expect(Math.round(composer?.getBoundingClientRect().right ?? 0)).toBe(402);

	const send = composer?.querySelector<HTMLElement>(
		"button[aria-label='Send message']",
	);

	await until(() => !!send);

	const column = getComputedStyle(document.documentElement).getPropertyValue(
		"--side-column-center",
	);

	const rect = send?.getBoundingClientRect();
	const center = rect ? rect.left + rect.width / 2 : 0;

	expect(Math.round(center)).toBe(402 - Number.parseFloat(column));
	expect(left).toBeGreaterThan(0);

	const top = box?.getBoundingClientRect().top ?? 0;
	const hit = document.elementFromPoint(right - 4, top + 4);

	expect(box?.contains(hit)).toBe(true);
});

it("carries the member list surface under the side column", async () => {
	await page.viewport(402, 874);
	document.documentElement.style.setProperty("--safe-area-right", "84px");

	const { store, channel } = mount(402, 874);

	sendGeometry(sideColumnGeometry());

	await until(() => document.documentElement.hasAttribute("data-side-column"));
	await until(() => !!store.communities.value());
	await openChannel(channel.name);
	await until(() => pane(1)?.style.transform === "");

	const popover = surfaceColor("bg-popover");
	const filledWhileSliding: boolean[] = [];
	const host = document.querySelector<HTMLElement>("[data-side-actions]");
	const trackedPanels: string[] = [];

	const backingObserver = new MutationObserver(() => {
		const shift = host?.style.getPropertyValue("--side-backing-shift") ?? "";

		if (!shift.endsWith("px")) return;

		trackedPanels.push(
			host?.style.getPropertyValue("--side-backing-panel") ?? "",
		);
	});

	if (host) backingObserver.observe(host, { attributeFilter: ["style"] });

	const observer = new MutationObserver((records) => {
		for (const record of records) {
			const surface = record.target as HTMLElement;

			if (surface.style.backgroundColor !== popover) continue;

			const frame = surface.closest<HTMLElement>("[data-pane-index]");

			filledWhileSliding.push(frame?.style.transform !== "");
		}
	});

	observer.observe(document.body, {
		subtree: true,
		attributeFilter: ["style"],
	});

	Array.from(document.querySelectorAll<HTMLElement>("button"))
		.find((button) => button.ariaLabel?.endsWith("show members"))
		?.click();

	await until(() => pane(2)?.style.transform === "");

	observer.disconnect();

	const surface = pane(2)?.querySelector<HTMLElement>(
		":scope > [data-pane-surface]",
	);

	const rect = surface?.getBoundingClientRect();

	expect(popover).not.toBe(surfaceColor("bg-background"));
	expect(surface?.style.backgroundColor).toBe(popover);
	expect(filledWhileSliding).toContain(true);
	expect(Math.round(rect?.right ?? 0)).toBe(402);
	expect(getComputedStyle(surface as HTMLElement).paddingRight).toBe("84px");

	backingObserver.disconnect();

	expect(trackedPanels).toContain(popover);
	expect(host?.style.getPropertyValue("--side-backing")).toBe(popover);
	expect(host?.style.getPropertyValue("--side-backing-shift")).toBe("200vw");

	const backing = host?.querySelector<HTMLElement>("[data-side-backing]");
	const button = backing?.nextElementSibling as HTMLElement;

	expect(backing?.getBoundingClientRect().width).toBe(44);
	expect(getComputedStyle(backing as HTMLElement).borderRadius).not.toBe("0px");
	expect(button.getBoundingClientRect().width).toBe(44);
});

it("carries the channel list surface under the side column", async () => {
	await page.viewport(402, 874);
	document.documentElement.style.setProperty("--safe-area-right", "84px");

	const { store } = mount(402, 874);

	sendGeometry(sideColumnGeometry());

	await until(() => document.documentElement.hasAttribute("data-side-column"));
	await until(() => !!store.communities.value());

	const surface = pane(0)?.querySelector<HTMLElement>(
		":scope > [data-pane-surface]",
	);

	await until(() => !!surface?.style.backgroundColor);

	const rect = surface?.getBoundingClientRect();

	const edge = document.elementFromPoint(
		(rect?.right ?? 0) - 84 - 1,
		(rect?.top ?? 0) + (rect?.height ?? 0) / 2,
	);

	let owner = edge as HTMLElement | null;

	while (
		owner &&
		getComputedStyle(owner).backgroundColor === "rgba(0, 0, 0, 0)"
	) {
		owner = owner.parentElement;
	}

	expect(surface?.style.backgroundColor).toBe(
		owner ? getComputedStyle(owner).backgroundColor : "",
	);

	const host = document.querySelector<HTMLElement>("[data-side-actions]");

	await until(
		() =>
			host?.style.getPropertyValue("--side-backing") ===
			surface?.style.backgroundColor,
	);
});
