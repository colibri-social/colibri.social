import "../../app.css";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { DesktopShell } from "../../shell/desktop/DesktopShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const TEXT = "social.colibri.beta.channel.text";

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	setLatency(0);
	document.body.replaceChildren();
});

const mount = async (latency: number) => {
	setLatency(0);
	await page.viewport(1440, 420);
	history.replaceState(null, "", `/app/c/${HQ}/${TEXT}/general`);

	const store = createDataStore(createMockSource({ live: false }));
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<DesktopShell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await expect.poll(header).toContain("Colibri HQ");
	setLatency(latency);
};

const header = () => {
	return (
		document.querySelector("[data-channel-list-header]")?.textContent ?? ""
	);
};

const scroller = () => {
	return document.querySelector<HTMLElement>(
		"[data-spaces-desktop]",
	) as HTMLElement;
};

const switchTo = async (name: RegExp, title: string) => {
	await userEvent.click(page.getByRole("button", { name }).first());
	await expect.poll(header).toContain(title);
};

for (const latency of [0, 300]) {
	it(`restores each Space's channel list offset with ${latency}ms latency`, async () => {
		await mount(latency);

		await expect
			.poll(() => scroller().scrollHeight - scroller().clientHeight)
			.toBeGreaterThan(120);

		scroller().scrollTop = 120;
		await expect.poll(() => scroller().scrollTop).toBe(120);

		await switchTo(/Night Owls/, "Night Owls");
		await expect.poll(() => scroller().scrollTop).toBe(0);

		await switchTo(/Colibri HQ/, "Colibri HQ");
		await expect.poll(() => scroller().scrollTop).toBe(120);
	});
}

it("keeps keyboard selection in view below the sticky header in both directions", async () => {
	await mount(0);

	const visible = () => {
		const row = scroller()
			.querySelector("[data-channel-row][data-active]")
			?.getBoundingClientRect();

		const header = scroller()
			.querySelector("[data-space-header-row]")
			?.getBoundingClientRect();

		return (
			!!row &&
			!!header &&
			row.top >= header.bottom &&
			row.bottom <= scroller().getBoundingClientRect().bottom
		);
	};

	await userEvent.keyboard("{Alt>}{ArrowDown}{/Alt}");
	await expect.poll(visible).toBe(true);
	expect(scroller().scrollTop).toBeGreaterThan(0);

	scroller().scrollTop = scroller().scrollHeight;
	await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
	await expect.poll(visible).toBe(true);
});
