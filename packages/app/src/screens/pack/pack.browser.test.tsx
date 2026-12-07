import "../../app.css";
import type { Did, LiveEvent } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { packTargetOf } from "../../data/emoji/shared-pack";
import { createMockSource, setLatency } from "../../data/mock/source";
import type { DataSource } from "../../data/source";
import { createDataStore, DataContext } from "../../data/store";
import { setVoiceSoundPlayer } from "../../data/voice";
import { openAppLink } from "../../native/deep-links";
import { Providers } from "../../providers";
import { DesktopShell } from "../../shell/desktop/DesktopShell";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d" as Did;
const OWLS = "did:plc:nightowlsartclub3e5f7g9h" as Did;

let dispose: (() => void) | undefined;
let mounted: ReturnType<typeof createMockSource> | undefined;

afterEach(() => {
	dispose?.();
	dispose = undefined;
	document.body.replaceChildren();
	history.replaceState(null, "", "/");
});

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("Timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const buttonNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLButtonElement>("button"),
	).find((button) => button.textContent?.trim() === name);
};

const withoutEmojiEvents = (source: DataSource): DataSource => {
	return new Proxy(source, {
		get: (target, key, receiver) => {
			if (key !== "subscribe") return Reflect.get(target, key, receiver);

			return (listener: (event: LiveEvent) => void) =>
				target.subscribe((event) => {
					if (event.$type !== "emojiEvent") listener(event);
				});
		},
	});
};

const mount = async (
	path: (rkey: string) => string,
	platform: "mobile" | "desktop" = "mobile",
	options: { missEmojiEvents?: boolean } = {},
) => {
	setLatency(0);
	setVoiceSoundPlayer(() => {});

	if (platform === "desktop") {
		await page.viewport(1440, 900);
		await until(() => matchMedia("(min-width: 768px)").matches);
	} else {
		await page.viewport(402, 874);
		await until(() => !matchMedia("(min-width: 768px)").matches);
	}

	const source = createMockSource({ live: false });
	const pack = (await source.listEmoji(HQ)).packs[0];

	mounted = source;

	if (!pack) throw new Error("HQ needs an emoji pack");

	history.replaceState(null, "", path(packTargetOf(pack.id).rkey));

	const store = createDataStore(
		options.missEmojiEvents ? withoutEmojiEvents(source) : source,
	);

	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
	document.body.append(host);

	dispose = render(
		() => (
			<DataContext.Provider value={store}>
				<Providers>
					{platform === "desktop" ? <DesktopShell /> : <MobileShell />}
				</Providers>
			</DataContext.Provider>
		),
		host,
	);

	return pack;
};

const listed = () => {
	return document.querySelector(
		"[data-pack-screen] [data-emoji-pack-view-all]",
	);
};

it("opens a shared pack from its link with every emoji and follows it", async () => {
	const pack = await mount((rkey) => `/app/emoji/${HQ}/${rkey}`);

	await until(() => !!listed());
	expect(listed()?.querySelectorAll("li")).toHaveLength(pack.emojis.length);
	expect(document.querySelector("[data-emoji-pack-card]")).toBeNull();
	expect(document.body.textContent).toContain(pack.name);

	expect(document.querySelector("[data-pack-summary]")?.textContent).toContain(
		`${pack.emojis.length} emoji`,
	);

	buttonNamed("Follow pack")?.click();
	await until(() => !!buttonNamed("Unfollow pack"));
});

it("opens the web share path", async () => {
	await mount((rkey) => `/emoji/${HQ}/${rkey}`);
	await until(() => !!listed());
});

it("shows the unavailable card for a pack that doesn't exist", async () => {
	await mount(() => `/app/emoji/${HQ}/3kdoesnotexist`);

	await until(
		() =>
			!!document.querySelector(
				'[data-pack-screen] [data-emoji-pack-card-unavailable="missing"]',
			),
	);
});

it("leaves the pack from the header", async () => {
	await mount((rkey) => `/app/emoji/${HQ}/${rkey}`);
	await until(() => !!document.querySelector("[data-pack-screen]"));

	const back = document.querySelector<HTMLButtonElement>(
		'button[aria-label="Back"]',
	);

	if (!back) throw new Error("Missing back button");

	await userEvent.click(back);
	await until(() => !location.pathname.startsWith("/app/emoji/"));
});

it("opens a shared pack on desktop as a modal with every emoji", async () => {
	const pack = await mount((rkey) => `/app/emoji/${HQ}/${rkey}`, "desktop");

	await until(() => !!listed());

	const dialog = listed()?.closest('[role="dialog"]');

	expect(dialog).not.toBeNull();
	expect(dialog?.textContent).toContain(pack.name);
	expect(dialog?.textContent).not.toContain("Emoji pack");
	expect(listed()?.getAttribute("data-platform")).toBe("desktop");
	expect(listed()?.querySelectorAll("li")).toHaveLength(pack.emojis.length);
	expect(document.querySelector("[data-emoji-pack-card]")).toBeNull();
});

const packLink = async (did: Did) => {
	if (!mounted) throw new Error("Mount the shell first");

	const pack = (await mounted.listEmoji(did)).packs[0];

	if (!pack) throw new Error(`${did} needs an emoji pack`);

	const { rkey } = packTargetOf(pack.id);

	return {
		pack,
		href: `https://colibri.social/app/emoji/${did}/${rkey}`,
	};
};

const dialogs = () => {
	return Array.from(document.querySelectorAll('[role="dialog"]'));
};

it("opens a second pack link over the first on mobile", async () => {
	const first = await mount((rkey) => `/app/emoji/${HQ}/${rkey}`);
	const second = await packLink(OWLS);

	await until(() => document.body.textContent?.includes(first.name) ?? false);

	openAppLink(second.href);

	await until(
		() => document.body.textContent?.includes(second.pack.name) ?? false,
	);

	expect(location.pathname).toBe(new URL(second.href).pathname);
});

it("swaps the desktop pack modal to the next pack link and closes it in one step", async () => {
	const first = await mount((rkey) => `/app/emoji/${HQ}/${rkey}`, "desktop");
	const second = await packLink(OWLS);

	await until(() => !!listed());
	expect(dialogs()[0]?.textContent).toContain(first.name);

	openAppLink(second.href);

	await until(
		() => dialogs()[0]?.textContent?.includes(second.pack.name) ?? false,
	);

	expect(dialogs()).toHaveLength(1);
	expect(dialogs()[0]?.textContent).not.toContain(first.name);
	expect(location.pathname).toBe(new URL(second.href).pathname);

	await userEvent.keyboard("{Escape}");
	await until(() => !location.pathname.startsWith("/app/emoji/"));
	await until(() => dialogs().length === 0);

	const again = await packLink(HQ);

	openAppLink(again.href);

	await until(() => dialogs()[0]?.textContent?.includes(first.name) ?? false);
});

it("leaves a swapped desktop pack modal with one step back", async () => {
	await mount((rkey) => `/app/emoji/${HQ}/${rkey}`, "desktop");

	const second = await packLink(OWLS);

	await until(() => !!listed());

	openAppLink(second.href);

	await until(
		() => dialogs()[0]?.textContent?.includes(second.pack.name) ?? false,
	);

	history.back();

	await until(() => !location.pathname.startsWith("/app/emoji/"));
	await until(() => dialogs().length === 0);
});

it("refetches a loaded catalog once when a linked pack is newer than it", async () => {
	await mount((rkey) => `/app/emoji/${HQ}/${rkey}`, "desktop", {
		missEmojiEvents: true,
	});

	await until(() => !!listed());

	if (!mounted) throw new Error("Mount the shell first");

	const fresh = await mounted.createEmojiPack({
		community: HQ,
		name: "Fresh batch",
		emojis: [],
	});

	const { rkey } = packTargetOf(fresh.id);

	await userEvent.keyboard("{Escape}");
	await until(() => dialogs().length === 0);

	openAppLink(`https://colibri.social/app/emoji/${HQ}/${rkey}`);

	await until(
		() => dialogs()[0]?.textContent?.includes("Fresh batch") ?? false,
	);

	expect(
		document.querySelector('[data-emoji-pack-card-unavailable="missing"]'),
	).toBeNull();
});
