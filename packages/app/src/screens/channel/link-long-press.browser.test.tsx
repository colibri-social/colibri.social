import { render } from "solid-js/web";
import { afterEach, expect, it, vi } from "vitest";
import "../../app.css";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const DEV_PATH = `/app/c/${HQ}/social.colibri.beta.channel.text/dev`;
const LINK = "https://example.com/hold-me";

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
let host: HTMLDivElement | undefined;

afterEach(() => {
	stop?.();
	host?.remove();
	vi.restoreAllMocks();
	history.replaceState(null, "", "/");
});

const hold = async (element: HTMLElement) => {
	const box = element.getBoundingClientRect();

	const init = {
		bubbles: true,
		pointerType: "touch",
		pointerId: 811,
		isPrimary: true,
		button: 0,
		clientX: box.left + box.width / 2,
		clientY: box.top + box.height / 2,
	};

	element.dispatchEvent(new PointerEvent("pointerdown", init));
	await wait(500);
	element.dispatchEvent(new PointerEvent("pointerup", init));
	element.click();
};

const pane = () => {
	return host?.querySelector('[data-pane-index="1"]') as HTMLElement;
};

const dialogNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[role='dialog']"),
	).find(
		(dialog) =>
			dialog.getAttribute("aria-label") === name ||
			dialog.textContent?.includes(name),
	);
};

const buttonNamed = (scope: ParentNode, name: string) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(element) => element.textContent?.trim() === name,
	);
};

const mountMobile = async () => {
	setLatency(0);
	history.replaceState(null, "", DEV_PATH);

	const store = createDataStore(createMockSource({ live: false }));

	host = document.createElement("div");
	host.style.cssText = "position:fixed;inset:0;width:402px;height:874px";
	document.body.append(host);

	stop = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<MobileShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await until(
		() => (pane()?.querySelectorAll("[data-message]").length ?? 0) > 3,
	);

	const community = store.communities
		.value()
		?.find((entry) => entry.did === HQ);

	const dev = community
		? store.space(community).channelBySlug("dev")
		: undefined;

	if (!dev) throw new Error("dev missing");

	const text = `Hold ${LINK} please`;
	const start = text.indexOf(LINK);

	await store.channel(dev.space).send({
		text,
		facets: [
			{
				index: { byteStart: start, byteEnd: start + LINK.length },
				features: [
					{ $type: "social.colibri.beta.richtext.facet#link", uri: LINK },
				],
			},
		],
	});

	await until(() => !!pane()?.querySelector(`a[href="${LINK}"]`));
};

it("opens link options when a link in a message is held", async () => {
	await mountMobile();

	const writeText = vi
		.spyOn(navigator.clipboard, "writeText")
		.mockResolvedValue();

	const link = pane().querySelector<HTMLElement>(
		`a[href="${LINK}"]`,
	) as HTMLElement;

	link.scrollIntoView({ block: "center" });
	await wait(300);
	await hold(link);
	await until(() => !!document.querySelector("[data-link-actions]"));
	await wait(300);

	const drawer = document
		.querySelector("[data-link-actions]")
		?.closest("[role='dialog']") as HTMLElement;

	expect(drawer.querySelector("[data-link-actions-url]")?.textContent).toBe(
		LINK,
	);

	expect(dialogNamed("Message actions")).toBeUndefined();
	(buttonNamed(drawer, "Copy link") as HTMLElement).click();
	await until(() => writeText.mock.calls.length > 0);
	expect(writeText).toHaveBeenCalledWith(LINK);
});
