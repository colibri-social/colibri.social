import { render } from "solid-js/web";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expectNoLayoutIssues } from "../../../../ui/src/foundations/layout-test";
import { skeyOf } from "../../data/ids";
import { createMockSource, setLatency } from "../../data/mock/source";
import { createDataStore, DataContext } from "../../data/store";
import { Providers } from "../../providers";
import { MobileShell } from "../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const TEXT = "social.colibri.beta.channel.text";
const DEV_THREADS = `/app/c/${HQ}/${TEXT}/dev/threads`;
const DEV_CHANNEL = `at:space/${HQ}/${TEXT}/dev`;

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
let originalPath = "/";
let pointerSeed = 100;

beforeEach(() => {
	originalPath = location.pathname + location.search;
});

afterEach(() => {
	stop?.();
	host?.remove();
	history.replaceState(null, "", originalPath);
});

const mount = async (path: string) => {
	setLatency(0);
	history.replaceState(null, "", path);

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

	return { store, root: host };
};

const buttonNamed = (scope: ParentNode, name: string | RegExp) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(element) => {
			const label =
				element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";

			return typeof name === "string" ? label === name : name.test(label);
		},
	);
};

const dialogNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>('[role="dialog"]'),
	).find(
		(element) =>
			element.getAttribute("aria-label") === name ||
			element.textContent?.includes(name),
	);
};

const hold = async (element: HTMLElement) => {
	const box = element.getBoundingClientRect();

	const init = {
		bubbles: true,
		pointerType: "touch",
		pointerId: ++pointerSeed,
		isPrimary: true,
		button: 0,
		clientX: box.left + box.width / 2,
		clientY: box.top + box.height / 2,
	};

	element.dispatchEvent(new PointerEvent("pointerdown", init));
	await wait(500);

	element.dispatchEvent(
		new PointerEvent("pointermove", {
			...init,
			clientX: init.clientX + 2,
			clientY: init.clientY + 2,
		}),
	);

	element.dispatchEvent(new PointerEvent("pointerup", init));
	element.click();
};

const pickFilter = (root: HTMLElement, label: string) => {
	return Array.from(root.querySelectorAll<HTMLElement>("label"))
		.find((element) => element.textContent?.trim() === label)
		?.click();
};

const threadRow = (root: HTMLElement, name: string) => {
	return Array.from(
		root.querySelectorAll<HTMLElement>("[data-thread-list] button"),
	).find((element) => element.textContent?.includes(name));
};

const openListMenu = async (root: HTMLElement, name: string) => {
	await until(() => !!threadRow(root, name));

	const row = threadRow(root, name) as HTMLElement;

	await hold(row);
	await until(() => !!dialogNamed(`${name} options`));
	await wait(400);

	return dialogNamed(`${name} options`) as HTMLElement;
};

const closedDialogs = () => {
	return until(() => !document.querySelector('[role="dialog"]'), 4000);
};

describe("thread chip menu", () => {
	it("opens the thread drawer from a hold on a thread card in the chat", async () => {
		const { root } = await mount(`/app/c/${HQ}/${TEXT}/dev`);

		const card = () => {
			return Array.from(
				root.querySelectorAll<HTMLElement>("[data-thread]"),
			).find((element) => element.textContent?.includes("Spring tuning"));
		};

		await until(() => !!card());
		await wait(400);
		await hold(card() as HTMLElement);
		await until(() => !!dialogNamed("Spring tuning options"));
		await wait(400);
		expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
		expect(location.pathname.endsWith("/dev")).toBe(true);

		await expectNoLayoutIssues(
			dialogNamed("Spring tuning options") as HTMLElement,
		);
	});
});

describe("thread list", () => {
	it("lists a channel's threads, filters them and opens one", async () => {
		const { store, root } = await mount(DEV_THREADS);

		await until(() => !!threadRow(root, "Spring tuning"));
		expect(root.textContent).toContain("Threads in #dev");
		await wait(300);

		await expectNoLayoutIssues(
			root.querySelector('[data-pane-index="2"]') as HTMLElement,
		);

		pickFilter(root, "Unread");
		await until(() => !threadRow(root, "Spring tuning"));
		expect(root.textContent).toContain("Nothing matches that filter");
		pickFilter(root, "Following");
		await until(() => !!threadRow(root, "Spring tuning"));
		pickFilter(root, "All");

		(threadRow(root, "Spring tuning") as HTMLElement).click();
		await until(() => /\/dev\/threads\/t\/[^/]+$/.test(location.pathname));

		const view = store.channel(DEV_CHANNEL as never).threads.value()?.[0];

		expect(location.pathname.endsWith(`/t/${skeyOf(view?.space ?? "")}`)).toBe(
			true,
		);

		await until(
			() =>
				!!root.querySelector(
					'[data-pane-index="3"] [aria-label="Thread options"]',
				),
		);

		history.back();
		await until(() => location.pathname === DEV_THREADS);
	});

	it("shows each thread's latest message on its row", async () => {
		const { root } = await mount(DEV_THREADS);

		await until(() => !!threadRow(root, "Spring tuning"));

		const row = threadRow(root, "Spring tuning") as HTMLElement;

		const last = () => {
			return row.querySelector<HTMLElement>("[data-thread-last]");
		};

		await until(() => !!last());

		expect(last()?.querySelector("[data-thread-last-text]")?.textContent).toBe(
			"Fair. Keeping it fixed.",
		);

		expect(
			last()?.querySelector("[data-author-name]")?.textContent?.trim(),
		).not.toBe("");

		expect(last()?.querySelector("[data-author-name]")?.textContent).not.toBe(
			"Someone",
		);

		const name = last()?.querySelector<HTMLElement>("[data-author-name]");
		const text = last()?.querySelector<HTMLElement>("[data-thread-last-text]");

		expect(name?.dir).toBe("auto");
		expect(text?.dir).toBe("auto");
		expect(name && getComputedStyle(name).unicodeBidi).toBe("isolate");
	});

	it("renames a thread in place from a hold on its row", async () => {
		const { store, root } = await mount(DEV_THREADS);
		const drawer = await openListMenu(root, "Spring tuning");

		await expectNoLayoutIssues(drawer);
		buttonNamed(drawer, "Rename thread")?.click();
		await until(() => !!drawer.querySelector("input"));

		const input = drawer.querySelector("input") as HTMLInputElement;

		input.value = "Spring tuning, round two";
		input.dispatchEvent(new InputEvent("input", { bubbles: true }));
		(drawer.querySelector("form") as HTMLFormElement).requestSubmit();
		await until(() => !!threadRow(root, "Spring tuning, round two"));
		await closedDialogs();

		const ref = DEV_CHANNEL as never;

		expect(store.channel(ref).threads.value()?.[0]?.name).toBe(
			"Spring tuning, round two",
		);
	});

	it("shows the AT-URI developer card in the thread drawer with developer mode on", async () => {
		const { store, root } = await mount(DEV_THREADS);

		store.setControls({ developerMode: true });

		const drawer = await openListMenu(root, "Spring tuning");

		await until(() => !!drawer.querySelector("[data-developer-mode]"));

		const card = drawer.querySelector("[data-developer-mode]") as HTMLElement;

		expect(buttonNamed(card, "Copy AT-URI")).toBeDefined();

		const thread = store
			.channel(DEV_CHANNEL as never)
			.threads.value()
			?.find((entry) => entry.name === "Spring tuning");

		expect(card.querySelector("a")?.getAttribute("href")).toBe(
			`https://pds.ls/${thread?.space}`,
		);

		await expectNoLayoutIssues(drawer);
	});

	it("hides the developer card in the thread drawer with developer mode off", async () => {
		const { store, root } = await mount(DEV_THREADS);

		store.setControls({ developerMode: false });

		const drawer = await openListMenu(root, "Spring tuning");

		expect(drawer.querySelector("[data-developer-mode]")).toBeNull();
	});

	it("leaves a thread from its drawer and follows it again", async () => {
		const { store, root } = await mount(DEV_THREADS);
		const drawer = await openListMenu(root, "Spring tuning");
		const ref = DEV_CHANNEL as never;
		const thread = store.channel(ref).threads.value()?.[0];

		buttonNamed(drawer, "Leave thread")?.click();

		await until(
			() => store.channel(ref).threads.value()?.[0]?.viewer.following === false,
		);

		expect(thread && store.threads.leftAt(thread.space)).toBeDefined();

		await closedDialogs();

		const reopened = await openListMenu(root, "Spring tuning");

		expect(buttonNamed(reopened, "Leave thread")).toBeUndefined();
		buttonNamed(reopened, "Follow thread")?.click();

		await until(
			() => store.channel(ref).threads.value()?.[0]?.viewer.following === true,
		);

		expect(thread && store.threads.leftAt(thread.space)).toBeUndefined();
		await closedDialogs();

		const followed = await openListMenu(root, "Spring tuning");

		expect(buttonNamed(followed, "Follow thread")).toBeUndefined();
		expect(buttonNamed(followed, "Leave thread")).toBeDefined();
	});

	it("closes a thread into the Closed section and reopens it when someone posts", async () => {
		const { store, root } = await mount(DEV_THREADS);
		const drawer = await openListMenu(root, "Spring tuning");

		buttonNamed(drawer, "Close thread")?.click();
		await until(() => !!root.querySelector("[data-closed-threads]"));
		await closedDialogs();

		const section = root.querySelector("[data-closed-threads]") as HTMLElement;

		expect(section.textContent).toContain("Closed · 1");
		expect(threadRow(root, "Spring tuning")).toBeUndefined();
		buttonNamed(section, "Show")?.click();
		await until(() => !!threadRow(root, "Spring tuning"));

		await expectNoLayoutIssues(
			root.querySelector('[data-pane-index="2"]') as HTMLElement,
		);

		const reopened = await openListMenu(root, "Spring tuning");

		expect(buttonNamed(reopened, "Reopen thread")).toBeDefined();
		(document.activeElement as HTMLElement | null)?.blur();
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		await closedDialogs();

		const ref = DEV_CHANNEL as never;

		const thread = store
			.channel(ref)
			.threads.value()
			?.find((entry) => entry.name === "Spring tuning");

		await store.channel(thread?.space as never).send({ text: "Back at it" });
		await until(() => !root.querySelector("[data-closed-threads]"));
		expect(threadRow(root, "Spring tuning")).toBeDefined();
	});

	it("locks and unlocks a thread from its row", async () => {
		const { store, root } = await mount(DEV_THREADS);
		const drawer = await openListMenu(root, "Spring tuning");

		buttonNamed(drawer, "Lock thread")?.click();

		const ref = DEV_CHANNEL as never;

		const spring = () => {
			return store
				.channel(ref)
				.threads.value()
				?.find((entry) => entry.name === "Spring tuning");
		};

		await until(() => !!spring()?.locked);
		await closedDialogs();

		const again = await openListMenu(root, "Spring tuning");

		buttonNamed(again, "Unlock thread")?.click();
		await until(() => !spring()?.locked);
	});

	it("deletes a thread from the list after confirming", async () => {
		const { root } = await mount(DEV_THREADS);
		const drawer = await openListMenu(root, "Spring tuning");

		buttonNamed(drawer, "Delete thread")?.click();
		await until(() => !!dialogNamed("Delete Spring tuning?"));

		const confirm = dialogNamed("Delete Spring tuning?") as HTMLElement;

		await wait(300);
		await expectNoLayoutIssues(confirm);
		buttonNamed(confirm, "Delete thread")?.click();
		await until(() => !threadRow(root, "Spring tuning"));
		await closedDialogs();
		expect(root.textContent).toContain("No threads in this channel yet");
	});

	it("deletes the open thread and pops back to the list", async () => {
		const { root } = await mount(DEV_THREADS);

		await until(() => !!threadRow(root, "Spring tuning"));
		(threadRow(root, "Spring tuning") as HTMLElement).click();

		await until(
			() =>
				!!root.querySelector(
					'[data-pane-index="3"] [aria-label="Thread options"]',
				),
		);

		await wait(500);

		(
			root.querySelector(
				'[data-pane-index="3"] [aria-label="Thread options"]',
			) as HTMLElement
		).click();

		await until(() => !!dialogNamed("Spring tuning options"));
		await wait(400);

		const drawer = dialogNamed("Spring tuning options") as HTMLElement;

		buttonNamed(drawer, "Delete thread")?.click();
		await until(() => !!dialogNamed("Delete Spring tuning?"));

		buttonNamed(
			dialogNamed("Delete Spring tuning?") as HTMLElement,
			"Delete thread",
		)?.click();

		await until(() => location.pathname === DEV_THREADS);
		await until(() => !threadRow(root, "Spring tuning"));
	});
});

describe("channel drawer", () => {
	it("shows an open chat as gone when its channel is deleted", async () => {
		const { store, root } = await mount(`/app/c/${HQ}/${TEXT}/dev`);

		await until(() => !!store.communities.value());

		const community = store.communities
			.value()
			?.find((entry) => entry.did === HQ);

		if (!community) throw new Error("hq missing");

		const space = store.space(community);

		await until(() => !!space.channelBySlug("dev"));
		await store.channels.remove(space.channelBySlug("dev") as never);

		await until(() =>
			(root.querySelector('[data-pane-index="1"]')?.textContent ?? "").includes(
				"doesn't exist anymore",
			),
		);
	});

	it("duplicates a channel", async () => {
		const { store } = await mount(`/app/c/${HQ}`);

		await until(() => !!store.communities.value());

		const community = store.communities
			.value()
			?.find((entry) => entry.did === HQ);

		if (!community) throw new Error("hq missing");

		const space = store.space(community);

		await until(() => !!space.channelBySlug("dev"));

		const created = await store.channels.duplicate(
			space.channelBySlug("dev") as never,
		);

		await until(
			() =>
				!!space.channels
					.value()
					?.some((entry) => entry.space === created.space),
		);

		expect(created.name).toBe("dev-copy");

		const category = space.categories
			.value()
			?.find((entry) => entry.channels.some((c) => c.space === created.space));

		expect(category).toBeDefined();
	});
});
