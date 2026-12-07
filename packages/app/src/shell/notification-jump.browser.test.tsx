import "../app.css";
import type { SpaceRef } from "@colibri-social/sdk";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { page } from "vitest/browser";
import { createMockSource, setLatency } from "../data/mock/source";
import { createDataStore, DataContext } from "../data/store";
import { setVoiceSoundPlayer } from "../data/voice";
import { pushActivations } from "../native/push/index";
import { Providers } from "../providers";
import { MobileShell } from "./MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const TEXT = "social.colibri.beta.channel.text";

let dispose: (() => void) | undefined;

afterEach(() => {
	setLatency(0);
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

const wait = (ms: number) => {
	return new Promise((resolve) => setTimeout(resolve, ms));
};

const prepare = async (back: number) => {
	setVoiceSoundPlayer(() => {});
	setLatency(0);
	await page.viewport(402, 874);
	await until(() => !matchMedia("(min-width: 768px)").matches);

	const source = createMockSource({ live: false });
	const space = source.world.spaces.find((entry) => entry.did === HQ);

	if (!space) throw new Error("Seed changed");

	const channels = space.channels
		.filter((entry) => entry.view.type === TEXT)
		.map((entry) => ({
			record: entry,
			messages: source.world.messagesOf(entry),
		}))
		.sort((a, b) => b.messages.length - a.messages.length);

	const busiest = channels[0];

	if (!busiest || busiest.messages.length < back + 10) {
		throw new Error("Seed changed");
	}

	const target = busiest.messages.at(-back);

	if (!target) throw new Error("Seed changed");

	busiest.record.readCursor = busiest.messages.at(-back - 6)?.rkey;

	return {
		source,
		channel: busiest.record.view.space as SpaceRef,
		rkey: target.rkey,
	};
};

const mount = (source: ReturnType<typeof createMockSource>) => {
	const store = createDataStore(source);
	const host = document.createElement("div");

	host.style.cssText = "position:fixed;inset:0";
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
};

const placement = (rkey: string) => {
	const row = document.querySelector<HTMLElement>(
		`[data-message-key="${CSS.escape(rkey)}"]`,
	);

	const scroller = row?.closest<HTMLElement>("[data-message-list-scroller]");

	if (!row || !scroller) return undefined;

	const box = scroller.getBoundingClientRect();
	const rect = row.getBoundingClientRect();

	return {
		top: Math.round(rect.top - box.top),
		bottom: Math.round(box.bottom - rect.bottom),
		height: Math.round(box.height),
		highlight: row.dataset.highlight,
	};
};

const settledOn = (rkey: string) => {
	return () => {
		const at = placement(rkey);

		return !!at && at.top >= 0 && at.bottom >= 0;
	};
};

const expectLanded = async (rkey: string) => {
	await until(settledOn(rkey), 4000).catch(() => {
		throw new Error(`Not in view: ${JSON.stringify(placement(rkey))}`);
	});

	await until(() => placement(rkey)?.highlight === "jumped", 2000).catch(() => {
		throw new Error(`No highlight: ${JSON.stringify(placement(rkey))}`);
	});

	await wait(800);

	const at = placement(rkey);

	expect(at?.top).toBeGreaterThanOrEqual(0);
	expect(at?.bottom).toBeGreaterThanOrEqual(0);
};

it("lands on the notified message when the app is open", async () => {
	const { source, channel, rkey } = await prepare(60);

	history.replaceState(null, "", `/app/c/${HQ}`);
	mount(source);
	await wait(1500);
	pushActivations.emit({ channel, rkey });
	await expectLanded(rkey);
});

it("lands on the notified message when the notification launches the app", async () => {
	const { source, channel, rkey } = await prepare(60);

	history.replaceState(null, "", `/app/c/${HQ}`);
	pushActivations.emit({ channel, rkey });
	mount(source);
	await expectLanded(rkey);
});

it("shows the newest message above the composer", async () => {
	const { source, channel, rkey } = await prepare(1);

	history.replaceState(null, "", `/app/c/${HQ}`);
	pushActivations.emit({ channel, rkey });
	mount(source);
	await expectLanded(rkey);
});
