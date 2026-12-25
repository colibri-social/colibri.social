import "../../app.css";
import type { SpaceRef } from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { createMessageCache } from "../../data/message-cache";
import {
	createMockSource,
	type MockSource,
	setLatency,
} from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { DesktopShell } from "../../shell/desktop/DesktopShell";
import { DEV_PATH, HQ, main, TEXT, until, wait } from "./desktop-test-kit";

const DEV = `at:space/${HQ}/${TEXT}/dev` as SpaceRef;
const OTHER_SPACE = "did:plc:nightowlsartclub3e5f7g9h";

let stop: (() => void) | undefined;

afterEach(() => {
	stop?.();
	stop = undefined;
	setLatency(0);
	localStorage.removeItem(DEVICE_KEYS.lastChannel(HQ));
});

const mountElsewhere = async () => {
	setLatency(0);
	await page.viewport(1440, 900);
	localStorage.setItem(DEVICE_KEYS.lastChannel(HQ), "dev");
	history.replaceState(null, "", `/app/c/${OTHER_SPACE}`);

	const base = createMockSource({ live: false });

	const source = {
		...base,
		subscribe: (listener) => {
			return base.subscribe((event) => {
				if (event.$type !== "seenEvent") listener(event);
			});
		},
	} satisfies MockSource;

	const space = source.world.spaces.find((entry) => entry.did === HQ);
	const dev = space?.channels.find((entry) => entry.view.space === DEV);
	const latest = await source.listMessages({ channel: DEV, limit: 40 });

	const sorted = latest.items
		.slice()
		.sort((a, b) => a.rkey.localeCompare(b.rkey));

	const newest = sorted.at(-1);

	const firstUnread = sorted.findLastIndex(
		(message) => message.author.did !== source.world.viewerDid,
	);

	const cached = sorted.slice(0, firstUnread);
	const lastRead = cached.at(-1);

	if (!space || !dev || !newest || !lastRead) throw new Error("Seed changed");

	dev.readCursor = lastRead.rkey;

	const cache = createMessageCache({ namespace: "space-switch", kv: null });

	cache.offer(DEV, cached, {
		cursor: latest.cursor,
		hasMore: !!latest.cursor,
		readCursor: lastRead.rkey,
	});

	const [epoch] = createSignal<number | undefined>(1);
	const store = createDataStore(source, { cache, live: { epoch } });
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

	await until(() => !!main()?.querySelector("article[data-message-key]"));
	await until(() => !!document.querySelector(`[data-rail-id="${HQ}"]`));
	await wait(300);

	const unread = () => {
		return store.space(space.view).unread("dev");
	};

	await until(() => unread().hasUnread);

	const switchToHq = async () => {
		setLatency(300);

		document
			.querySelector<HTMLElement>(`[data-rail-id="${HQ}"] button`)
			?.click();

		await until(() => location.pathname === DEV_PATH);
		await until(() => store.channel(DEV).confirmed());
		await wait(500);
	};

	return { store, cached, newest, switchToHq, unread };
};

it("reads an unread channel that a Space switch opens at the bottom", async () => {
	const { store, newest, switchToHq, unread } = await mountElsewhere();

	await switchToHq();
	expect(store.channel(DEV).messages().at(-1)?.rkey).toBe(newest.rkey);
	expect(unread()).toEqual({ hasUnread: false, mentions: 0 });
});

it("keeps a channel unread when a Space switch opens it scrolled up", async () => {
	const { store, cached, switchToHq, unread } = await mountElsewhere();
	const saved = cached[2];

	if (!saved) throw new Error("Seed changed");

	store.scrollPositions.set(DEV, { candidates: [{ key: saved.rkey, top: 0 }] });
	await switchToHq();
	expect(unread().hasUnread).toBe(true);
});
