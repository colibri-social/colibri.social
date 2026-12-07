import "../app.css";
import type { ChannelView, CommunityView } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { channelSlug } from "../data/ids";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext } from "../data/store";
import { Providers } from "../providers";
import { usePlatform } from "../screen/platform";
import { DesktopShell } from "./desktop/DesktopShell";
import { MobileShell } from "./MobileShell";

const TEXT = "social.colibri.beta.channel.text";

let dispose: (() => void) | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	vi.restoreAllMocks();
	document.body.replaceChildren();
	history.replaceState(null, "", "/");
});

const mount = async (options: {
	desktop: boolean;
	open: (count: number) => number;
}) => {
	setLatency(0);

	await page.viewport(
		options.desktop ? 1440 : 402,
		options.desktop ? 900 : 874,
	);

	const platform = usePlatform();

	await expect.poll(() => platform() === "desktop").toBe(options.desktop);

	const source = createMockSource({ live: false });
	const store = createDataStore(source);

	await expect.poll(() => store.communities.value()).toBeTruthy();

	const list = store.communities.value() ?? [];
	const target = list[options.open(list.length)] as CommunityView;

	const channels = await source.listChannels(target.did);

	const channel = channels.find((entry) => entry.type === TEXT) as ChannelView;

	history.replaceState(
		null,
		"",
		`/app/c/${target.did}/${TEXT}/${channelSlug(channel)}`,
	);

	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	const Shell = options.desktop ? DesktopShell : MobileShell;

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					<Shell />
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	await expect
		.poll(() => document.querySelector("article[data-message-key]"))
		.toBeTruthy();

	return { source, store, list, target };
};

const spaceOfPath = () => {
	return location.pathname.split("/")[3];
};

describe.each([
	["desktop", true],
	["mobile", false],
])("a Space removed elsewhere on %s", (_, desktop) => {
	it("moves to the Space below it in the rail", async () => {
		const errors = vi.spyOn(console, "error");
		const { source, list, target } = await mount({ desktop, open: () => 1 });

		source.emit({
			$type: "communityEvent",
			event: "delete",
			community: target,
		});

		await expect.poll(spaceOfPath).toBe(list[2]?.did);
		expect(location.pathname).not.toContain(target.did);

		const reported = errors.mock.calls.filter(
			(call) => !String(call[0]).includes("ResizeObserver loop"),
		);

		expect(reported).toEqual([]);
	});

	it("moves to the Space above when the last one goes away", async () => {
		const { source, list, target } = await mount({
			desktop,
			open: (count) => count - 1,
		});

		source.emit({ $type: "communityRemovedEvent", community: target.did });
		await expect.poll(spaceOfPath).toBe(list[list.length - 2]?.did);
	});

	it("moves on when the viewer is removed from the open Space", async () => {
		const { source, list, target } = await mount({
			desktop,
			open: () => 1,
		});

		source.emit({
			$type: "memberLeaveEvent",
			community: target.did,
			subject: source.world.viewerDid,
		});

		await expect.poll(spaceOfPath).toBe(list[2]?.did);
	});

	it("stays put when a different Space goes away", async () => {
		const { source, list } = await mount({ desktop, open: () => 1 });
		const path = location.pathname;

		source.emit({
			$type: "communityRemovedEvent",
			community: (list[0] as CommunityView).did,
		});

		await expect
			.poll(() => document.querySelectorAll("[data-rail-item]").length)
			.toBeLessThan(list.length);

		expect(location.pathname).toBe(path);
	});
});
