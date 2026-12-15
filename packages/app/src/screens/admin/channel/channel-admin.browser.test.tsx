import "../../../app.css";
import { render } from "solid-js/web";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { page as browser } from "vitest/browser";
import { expectNoLayoutIssues } from "../../../../../ui/src/foundations/layout-test";
import { channelSlug } from "../../../data/ids";
import { createMockSource, setLatency } from "../../../data/mock/source";
import { createDataStore, DataContext } from "../../../data/store";
import { Providers } from "../../../providers";
import { DesktopShell } from "../../../shell/desktop/DesktopShell";
import { MobileShell } from "../../../shell/MobileShell";

const HQ = "did:plc:colibrihqspace2a4b6c8d";
const OWLS = "did:plc:nightowlsartclub3e5f7g9h";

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
let pointerSeed = 400;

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

	await until(() => !!store.communities.value());

	const community = store.communities
		.value()
		?.find((entry) => entry.did === HQ);

	if (!community) throw new Error("hq missing");

	return { store, root: host, space: store.space(community) };
};

const textOf = (element: Element) => {
	return (
		element.getAttribute("aria-label") ?? element.textContent?.trim() ?? ""
	);
};

const buttonNamed = (scope: ParentNode, name: string | RegExp) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(element) =>
			typeof name === "string"
				? textOf(element) === name
				: name.test(textOf(element)),
	);
};

const unsavedBar = (scope: ParentNode) => {
	return scope.querySelector<HTMLElement>("[data-unsaved-changes-bar]");
};

const barShown = (scope: ParentNode) => {
	return unsavedBar(scope)?.dataset.visible !== undefined;
};

const saveFromBar = async (scope: ParentNode) => {
	await until(() => barShown(scope));
	buttonNamed(unsavedBar(scope) as HTMLElement, "Save")?.click();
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

const topPane = (root: HTMLElement) => {
	const panes = Array.from(
		root.querySelectorAll<HTMLElement>("[data-pane-index]"),
	);

	return panes.sort(
		(a, b) => Number(b.dataset.paneIndex) - Number(a.dataset.paneIndex),
	)[0] as HTMLElement;
};

const backFrom = (root: HTMLElement) => {
	return root
		.querySelector<HTMLElement>("[data-pane][data-pane-active] header button")
		?.click();
};

const settledActive = async (root: HTMLElement) => {
	await until(() => {
		const pane = root.querySelector<HTMLElement>(
			"[data-pane][data-pane-active]",
		);

		return !!pane && !pane.style.transform;
	});

	await wait(100);
};

const field = (scope: ParentNode, label: string) => {
	const element = Array.from(
		scope.querySelectorAll<HTMLLabelElement>("label"),
	).find((entry) => entry.textContent?.trim() === label);

	const id = element?.getAttribute("for");

	return (id ? document.getElementById(id) : undefined) as
		| HTMLInputElement
		| HTMLTextAreaElement
		| undefined;
};

const typeInto = (
	input: HTMLInputElement | HTMLTextAreaElement,
	value: string,
) => {
	input.value = value;
	input.dispatchEvent(new InputEvent("input", { bubbles: true }));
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
	element.dispatchEvent(new PointerEvent("pointerup", init));
	element.click();
};

const channelRow = (root: HTMLElement, name: string) => {
	return Array.from(
		root.querySelectorAll<HTMLElement>(
			'[data-pane-index="0"] [data-channel-row]',
		),
	).find(
		(element) =>
			element.querySelector("[data-channel-name]")?.textContent?.trim() ===
			name,
	);
};

const categoryHeader = (root: HTMLElement, name: string) => {
	return Array.from(
		root.querySelectorAll<HTMLElement>(
			'[data-pane-index="0"] [data-category-header]',
		),
	).find((element) => element.textContent?.trim().startsWith(name));
};

const openPage = async (root: HTMLElement, title: string) => {
	await until(() => topPane(root)?.textContent?.includes(title) ?? false);

	await until(() => {
		const pane = topPane(root);
		const edge = pane?.querySelector<HTMLElement>("[data-pane-edge]");

		return (
			!!pane &&
			!pane.style.transform &&
			(!edge || edge.style.visibility === "hidden")
		);
	});

	await wait(100);

	return topPane(root).querySelector<HTMLElement>(
		":scope > div:not([data-pane-edge])",
	) as HTMLElement;
};

const sectionsOf = (dialog: HTMLElement) => {
	return Array.from(dialog.querySelectorAll("section")).map((group) =>
		Array.from(group.querySelectorAll("button")).map((button) =>
			button.textContent?.trim(),
		),
	);
};

const openDrawerFor = async (element: HTMLElement, name: string) => {
	await hold(element);
	await until(() => !!dialogNamed(`${name} options`));
	await wait(400);

	return dialogNamed(`${name} options`) as HTMLElement;
};

const toggle = (scope: ParentNode, title: string) => {
	return Array.from(
		scope.querySelectorAll<HTMLElement>('[role="switch"]'),
	).find(
		(element) =>
			element.closest("[data-list-toggle-row]")?.textContent?.includes(title) ??
			false,
	);
};

const pick = (scope: ParentNode, name: string) => {
	return (
		scope.querySelector<HTMLElement>(
			`[role="checkbox"][aria-label="${name}"]`,
		) ??
		Array.from(
			scope.querySelectorAll<HTMLElement>("[data-selectable-row]"),
		).find((element) => element.textContent?.includes(name))
	)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
};

const overrideTargets = (scope: ParentNode) => {
	return Array.from(
		scope.querySelectorAll<HTMLElement>("[data-override-target]"),
	).map((element) => element.dataset.overrideTarget);
};

const overrideRow = (scope: ParentNode, permission: string) => {
	return scope.querySelector<HTMLElement>(
		`[data-permission-override-row="${permission}"]`,
	);
};

const overrideState = (scope: ParentNode, permission: string) => {
	return overrideRow(scope, permission)?.dataset.overrideState;
};

const chooseOverride = (
	scope: ParentNode,
	permission: string,
	state: "Deny" | "Inherit" | "Allow",
) => {
	return Array.from(
		overrideRow(scope, permission)?.querySelectorAll<HTMLElement>("label") ??
			[],
	)
		.find((element) => element.textContent?.trim() === state)
		?.click();
};

const openSpaceMenuEntry = async (root: HTMLElement, entry: string) => {
	await until(() => !!buttonNamed(root, /^Colibri HQ, Space options/));
	buttonNamed(root, /^Colibri HQ, Space options/)?.click();
	await until(() => !!dialogNamed("Colibri HQ"));

	await until(
		() => !!buttonNamed(dialogNamed("Colibri HQ") as HTMLElement, entry),
	);

	await wait(400);
	buttonNamed(dialogNamed("Colibri HQ") as HTMLElement, entry)?.click();
};

describe("channel drawer", () => {
	it("groups its actions like the design and opens channel settings", async () => {
		const { root } = await mount(`/app/c/${HQ}`);

		await until(() => !!channelRow(root, "design"));

		const drawer = await openDrawerFor(
			channelRow(root, "design") as HTMLElement,
			"design",
		);

		await expectNoLayoutIssues(drawer);

		expect(sectionsOf(drawer).slice(0, 2)).toEqual([
			[
				"Mark as read",
				"Mute channel",
				"Start a thread",
				"Show all threads",
				"Copy channel link",
			],
			["Duplicate", "Edit channel"],
		]);

		expect(buttonNamed(drawer, "Delete channel")).toBeDefined();
		buttonNamed(drawer, "Edit channel")?.click();
		await openPage(root, "Channel settings");

		await until(
			() => location.pathname === `/app/c/${HQ}/manage/channel/design`,
		);
	});
});

describe("channel settings", () => {
	it("edits the name, description and category and saves only what changed", async () => {
		const { root, space } = await mount(`/app/c/${HQ}/manage/channel/design`);
		const page = await openPage(root, "Channel settings");

		await expectNoLayoutIssues(page);
		expect(barShown(page)).toBe(false);
		expect(unsavedBar(page)?.hasAttribute("inert")).toBe(true);
		expect(buttonNamed(topPane(root), "Save")?.closest("header")).toBeFalsy();
		expect(buttonNamed(page, "Close channel settings")).toBeDefined();

		const name = field(page, "Channel name") as HTMLInputElement;

		expect(name.value).toBe("design");
		typeInto(name, "design-review");

		typeInto(
			field(page, "Channel description") as HTMLTextAreaElement,
			"Weekly critique of everything visual",
		);

		const category = () => {
			return buttonNamed(page, /^Category/);
		};

		const before = category()?.textContent ?? "";

		category()?.click();
		await until(() => !!dialogNamed("Category"));

		const sheet = dialogNamed("Category") as HTMLElement;

		await wait(400);
		await expectNoLayoutIssues(sheet);

		const staff = Array.from(sheet.querySelectorAll<HTMLElement>("label")).find(
			(element) => element.textContent?.trim() === "Staff",
		);

		staff?.click();
		await until(() => category()?.textContent !== before);
		expect(category()?.textContent).toContain("Staff");
		await saveFromBar(page);
		await until(() => space.channelBySlug("design")?.name === "design-review");

		const view = space.channelBySlug("design");

		expect(view?.description).toBe("Weekly critique of everything visual");
		expect(view?.category).toBe("staff");
		await until(() => !barShown(page));
		expect(location.pathname).toBe(`/app/c/${HQ}/manage/channel/design`);
	});

	it("saves No category from the mobile category drawer", async () => {
		const { root, space } = await mount(`/app/c/${HQ}/manage/channel/design`);
		const page = await openPage(root, "Channel settings");

		const category = () => {
			return buttonNamed(page, /^Category/);
		};

		expect(category()?.textContent).toContain("Build");
		category()?.click();

		await browser
			.getByRole("dialog", { name: "Category" })
			.getByText("No category", { exact: true })
			.click();

		expect(category()?.textContent).toContain("No category");
		expect(space.channelBySlug("design")?.category).toBe("build");
		await saveFromBar(page);
		await until(() => !barShown(page));
		expect(space.channelBySlug("design")).toBeDefined();
		expect(space.channelBySlug("design")?.category).toBeUndefined();
	});

	it("keeps the unsaved changes bar clear of the last control", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel/design`);
		const page = await openPage(root, "Channel settings");

		typeInto(field(page, "Channel name") as HTMLInputElement, "design-2");
		await until(() => barShown(page));

		const scroller = page.querySelector<HTMLElement>("[data-scroll-y]");

		if (scroller) scroller.scrollTop = scroller.scrollHeight;

		await wait(250);

		const last = buttonNamed(page, "Delete channel") as HTMLElement;
		const bar = unsavedBar(page) as HTMLElement;
		const card = bar.firstElementChild as HTMLElement;

		expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			card.getBoundingClientRect().top + 0.5,
		);

		const pane = topPane(root).getBoundingClientRect();

		expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			pane.bottom,
		);

		await expectNoLayoutIssues(page);
	});

	it("sets the channel's link previews and can follow the Space again", async () => {
		const { root, space, store } = await mount(
			`/app/c/${HQ}/manage/channel/design`,
		);

		const sent: Record<string, unknown>[] = [];
		const update = store.source.updateChannel;

		store.source.updateChannel = (input) => {
			sent.push({ ...input });

			return update(input);
		};

		const checked = (page: HTMLElement) => {
			return page.querySelector<HTMLInputElement>('input[type="radio"]:checked')
				?.value;
		};

		const chooseAndSave = async (page: HTMLElement, title: string) => {
			const row = Array.from(page.querySelectorAll<HTMLElement>("label")).find(
				(element) => element.textContent?.trim().startsWith(title),
			);

			if (!row) throw new Error(`no ${title} choice`);

			row.click();
			await saveFromBar(page);
			await until(() => !barShown(page));
		};

		const page = await openPage(root, "Channel settings");

		await expectNoLayoutIssues(page);
		expect(checked(page)).toBe("space");
		expect(page.textContent).toContain("Previews are on there right now.");
		await chooseAndSave(page, "Hide previews");
		expect(space.channelBySlug("design")?.linkEmbeds).toBe(false);
		expect(sent.at(-1)).toMatchObject({ linkEmbeds: false });
		expect(sent.at(-1)).not.toHaveProperty("removeLinkEmbeds");
		buttonNamed(page, "Close channel settings")?.click();
		await until(() => location.pathname === `/app/c/${HQ}`);

		await until(() => !!channelRow(root, "design"));

		const drawer = await openDrawerFor(
			channelRow(root, "design") as HTMLElement,
			"design",
		);

		buttonNamed(drawer, "Edit channel")?.click();

		const reopened = await openPage(root, "Channel settings");

		await until(() => checked(reopened) === "off");
		await chooseAndSave(reopened, "Follow the Space");
		expect(sent.at(-1)).toMatchObject({ removeLinkEmbeds: true });
		expect(sent.at(-1)).not.toHaveProperty("linkEmbeds");
		expect(space.channelBySlug("design")?.linkEmbeds).toBeUndefined();
	});

	it("offers voice permissions for a voice channel", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel/lounge`);
		const page = await openPage(root, "Channel settings");

		buttonNamed(page, /^Channel permissions/)?.click();

		const permissions = await openPage(root, "Channel permissions");

		permissions
			.querySelector<HTMLElement>('[data-override-target="members"]')
			?.click();

		const editor = await openPage(root, "Members");

		await until(() => !!overrideRow(editor, "voice.connect"));
		expect(overrideRow(editor, "voice.speak")).not.toBeNull();
		expect(overrideRow(editor, "message.send")).not.toBeNull();
		expect(overrideRow(editor, "thread.create")).toBeNull();
	});

	it("edits channel permissions on pushed pages that go back one level at a time", async () => {
		const { root, space } = await mount(`/app/c/${HQ}/manage/channel/dev`);
		const page = await openPage(root, "Channel settings");

		buttonNamed(page, /^Channel permissions/)?.click();

		const permissions = await openPage(root, "Channel permissions");

		expect(location.pathname).toBe(
			`/app/c/${HQ}/manage/channel-permissions/dev`,
		);

		expect(document.querySelector("[data-full-screen-sheet]")).toBeNull();
		await expectNoLayoutIssues(permissions);
		expect(overrideTargets(permissions)).toEqual(["members"]);
		buttonNamed(permissions, "Add")?.click();

		const picker = await openPage(root, "Add role or member");

		expect(location.pathname).toBe(
			`/app/c/${HQ}/manage/channel-audience/dev~add`,
		);

		await until(() => picker.querySelector("[data-audience-picker]") !== null);
		await expectNoLayoutIssues(picker);
		pick(picker, "Moderators");

		const editor = await openPage(root, "Moderators");

		await until(() => editor.querySelector("[data-override-editor]") !== null);
		expect(overrideRow(editor, "voice.speak")).toBeNull();
		chooseOverride(editor, "message.send", "Deny");
		await until(() => overrideState(editor, "message.send") === "deny");
		await until(() => barShown(editor));
		await expectNoLayoutIssues(editor);
		backFrom(root);

		await until(
			() => location.pathname === `/app/c/${HQ}/manage/channel-permissions/dev`,
		);

		await settledActive(root);
		expect(overrideTargets(permissions)).toEqual(["members", "mods"]);

		expect(
			permissions.querySelector('[data-override-target="mods"]')?.textContent,
		).toContain("1 denied");

		expect(barShown(permissions)).toBe(true);
		backFrom(root);
		await until(() => location.pathname === `/app/c/${HQ}/manage/channel/dev`);
		await settledActive(root);
		await saveFromBar(page);

		await until(
			() => !!space.channelBySlug("dev")?.permissionOverrides?.length,
		);

		expect(space.channelBySlug("dev")?.permissionOverrides).toEqual([
			{ role: "mods", allow: [], deny: ["message.send"] },
		]);

		await until(() => !barShown(page));
		expect(location.pathname).toBe(`/app/c/${HQ}/manage/channel/dev`);
	});

	it("removes a member override from its editor", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel/dev`);
		const page = await openPage(root, "Channel settings");

		buttonNamed(page, /^Channel permissions/)?.click();

		const permissions = await openPage(root, "Channel permissions");

		buttonNamed(permissions, "Add")?.click();

		const picker = await openPage(root, "Add role or member");

		await until(() => picker.querySelector("[data-audience-picker]") !== null);
		await until(() => picker.textContent?.includes("Mira Okafor") ?? false);
		pick(picker, "Mira Okafor");

		await until(() =>
			decodeURIComponent(location.pathname).includes("~member:"),
		);

		const did = decodeURIComponent(location.pathname).split("~member:")[1];

		await until(() => !!topPane(root).querySelector("[data-override-editor]"));
		await settledActive(root);

		const editor = topPane(root);

		expect(overrideTargets(permissions)).toContain(did);
		buttonNamed(editor, "Remove override")?.click();

		await until(
			() => location.pathname === `/app/c/${HQ}/manage/channel-permissions/dev`,
		);

		await settledActive(root);
		expect(overrideTargets(permissions)).not.toContain(did);
	});

	it("opens the channel settings when a permissions link has no settings page under it", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel-permissions/dev`);

		await openPage(root, "Channel settings");
		await until(() => location.pathname.endsWith("/manage/channel/dev"));
	});

	it("deletes a channel after typing its name in the confirmation", async () => {
		const { root, space } = await mount(
			`/app/c/${HQ}/manage/channel/off-topic`,
		);

		const page = await openPage(root, "Channel settings");

		buttonNamed(page, "Delete channel")?.click();
		await until(() => !!dialogNamed("Delete #off-topic?"));

		const dialog = dialogNamed("Delete #off-topic?") as HTMLElement;

		await wait(300);
		await expectNoLayoutIssues(dialog);

		const confirm = () => {
			return Array.from(dialog.querySelectorAll<HTMLElement>("button")).filter(
				(element) => textOf(element) === "Delete channel",
			)[0];
		};

		expect(confirm()?.hasAttribute("disabled")).toBe(true);
		typeInto(field(dialog, "Channel name") as HTMLInputElement, "off-topic");
		await until(() => !confirm()?.hasAttribute("disabled"));
		confirm()?.click();
		await until(() => !space.channelBySlug("off-topic"));
		await until(() => location.pathname === `/app/c/${HQ}`);
	});

	it("blocks closing with unsaved edits until they're cancelled", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel/general`);
		const page = await openPage(root, "Channel settings");
		const name = field(page, "Channel name") as HTMLInputElement;

		typeInto(name, "general-chat");
		await until(() => barShown(page));
		buttonNamed(page, "Close channel settings")?.click();
		await until(() => unsavedBar(page)?.dataset.attention !== undefined);
		await wait(300);
		expect(dialogNamed("Discard changes?")).toBeUndefined();
		expect(location.pathname).toBe(`/app/c/${HQ}/manage/channel/general`);
		buttonNamed(unsavedBar(page) as HTMLElement, "Cancel")?.click();
		await until(() => !barShown(page));
		expect(name.value).toBe("general");
		buttonNamed(page, "Close channel settings")?.click();
		await until(() => location.pathname === `/app/c/${HQ}`);
	});

	it("shows the developer card only in developer mode", async () => {
		const { root, store } = await mount(`/app/c/${HQ}/manage/channel/general`);
		const page = await openPage(root, "Channel settings");

		expect(buttonNamed(page, "Copy AT-URI")).toBeUndefined();
		store.setControls({ developerMode: true });
		await until(() => !!buttonNamed(page, /Copy AT-URI/));
	});

	it("shows a gone screen for a missing channel and a blocked one without permission", async () => {
		const { root } = await mount(`/app/c/${HQ}/manage/channel/nope`);

		await until(
			() =>
				topPane(root)?.textContent?.includes(
					"This channel doesn't exist anymore",
				) ?? false,
		);

		stop?.();
		host?.remove();

		const owls = await mount(`/app/c/${OWLS}/manage/channel/gifs`);

		await until(
			() =>
				topPane(owls.root)?.textContent?.includes(
					"You can't manage this channel",
				) ?? false,
		);

		expect(buttonNamed(topPane(owls.root), "Save")).toBeUndefined();
	});
});

describe("channel creation", () => {
	it("creates a private channel in two steps and opens it", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create channel");

		const page = await openPage(root, "Create new channel");

		await until(() => location.pathname === `/app/c/${HQ}/manage/channel/new`);
		await expectNoLayoutIssues(page);
		buttonNamed(page, "Create")?.click();

		await until(
			() => page.textContent?.includes("Give the channel a name.") ?? false,
		);

		typeInto(field(page, "Channel name") as HTMLInputElement, "launch-room");
		toggle(page, "Make channel private?")?.click();
		await until(() => !!buttonNamed(page, "Next"));
		buttonNamed(page, "Next")?.click();

		await until(
			() => page.textContent?.includes("Add members and roles") ?? false,
		);

		await expectNoLayoutIssues(page);
		expect(buttonNamed(page, "Skip")).toBeDefined();
		buttonNamed(page, "Back")?.click();

		await until(
			() => page.textContent?.includes("Create new channel") ?? false,
		);

		expect((field(page, "Channel name") as HTMLInputElement).value).toBe(
			"launch-room",
		);

		buttonNamed(page, "Next")?.click();
		await until(() => page.querySelector("[data-audience-picker]") !== null);
		pick(page, "Moderators");
		await until(() => !!buttonNamed(page, "Create"));
		buttonNamed(page, "Create")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) => channel.name === "launch-room",
			),
		);

		const created = (space.channels.value() ?? []).find(
			(channel) => channel.name === "launch-room",
		);

		expect(created?.permissionOverrides).toEqual([
			{ role: "members", allow: [], deny: ["channel.view"] },
			{ role: "mods", allow: ["channel.view"], deny: [] },
		]);

		expect(created?.private).toBe(true);

		await until(() =>
			location.pathname.endsWith(
				`/${channelSlug(created ?? { space: "x" as never })}`,
			),
		);
	});

	it("skipping the audience keeps a private channel to yourself", async () => {
		const { root, space, store } = await mount(
			`/app/c/${HQ}/manage/channel/new`,
		);

		const page = await openPage(root, "Create new channel");

		typeInto(field(page, "Channel name") as HTMLInputElement, "secret-plans");
		toggle(page, "Make channel private?")?.click();
		await until(() => !!buttonNamed(page, "Next"));
		buttonNamed(page, "Next")?.click();
		await until(() => !!buttonNamed(page, "Skip"));
		buttonNamed(page, "Skip")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) => channel.name === "secret-plans",
			),
		);

		const created = (space.channels.value() ?? []).find(
			(channel) => channel.name === "secret-plans",
		);

		expect(created?.permissionOverrides).toEqual([
			{ role: "members", allow: [], deny: ["channel.view"] },
			{ member: store.viewer.did, allow: ["channel.view"], deny: [] },
		]);

		await until(() =>
			location.pathname.includes("/social.colibri.beta.channel.text/"),
		);
	});

	it("creates a public voice channel and returns to the list", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create channel");

		const page = await openPage(root, "Create new channel");

		typeInto(field(page, "Channel name") as HTMLInputElement, "hangout");

		Array.from(page.querySelectorAll<HTMLElement>("label"))
			.find((element) => element.textContent?.trim().startsWith("Voice"))
			?.click();

		buttonNamed(page, "Create")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) =>
					channel.name === "hangout" &&
					channel.type === "social.colibri.beta.channel.voice",
			),
		);

		await until(() => location.pathname === `/app/c/${HQ}`);
	});

	it("starts fresh when creating another voice channel", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create channel");

		const page = await openPage(root, "Create new channel");

		typeInto(field(page, "Channel name") as HTMLInputElement, "hangout");

		Array.from(page.querySelectorAll<HTMLElement>("label"))
			.find((element) => element.textContent?.trim().startsWith("Voice"))
			?.click();

		buttonNamed(page, "Create")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) =>
					channel.name === "hangout" &&
					channel.type === "social.colibri.beta.channel.voice",
			),
		);

		await until(() => location.pathname === `/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create channel");

		const next = await openPage(root, "Create new channel");

		expect((field(next, "Channel name") as HTMLInputElement).value).toBe("");
	});
});

describe("categories", () => {
	it("groups the category drawer like the design and mutes every channel", async () => {
		const { root, space, store } = await mount(`/app/c/${HQ}`);

		await until(() => !!categoryHeader(root, "Build"));

		const drawer = await openDrawerFor(
			categoryHeader(root, "Build") as HTMLElement,
			"Build",
		);

		await expectNoLayoutIssues(drawer);

		expect(sectionsOf(drawer).slice(0, 2)).toEqual([
			["Mark as read", "Mute category"],
			["Edit category", "Create channel"],
		]);

		expect(buttonNamed(drawer, "Delete category")).toBeDefined();
		buttonNamed(drawer, "Mute category")?.click();

		const build = (space.categories.value() ?? []).find(
			(category) => category.rkey === "build",
		);

		await until(
			() => !!build?.channels.every((channel) => store.isMuted(channel.space)),
		);
	});

	it("renames a category from its drawer", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await until(() => !!categoryHeader(root, "Build"));

		const drawer = await openDrawerFor(
			categoryHeader(root, "Build") as HTMLElement,
			"Build",
		);

		buttonNamed(drawer, "Edit category")?.click();

		const page = await openPage(root, "Category settings");

		await until(
			() => location.pathname === `/app/c/${HQ}/manage/category/build`,
		);

		await expectNoLayoutIssues(page);
		typeInto(field(page, "Category name") as HTMLInputElement, "Engineering");
		await saveFromBar(page);

		await until(() =>
			(space.categories.value() ?? []).some(
				(category) =>
					category.rkey === "build" && category.name === "Engineering",
			),
		);

		await until(() => !!categoryHeader(root, "Engineering"));
		await until(() => !barShown(page));
		expect(location.pathname).toBe(`/app/c/${HQ}/manage/category/build`);
	});

	it("applies category overrides to every channel in it", async () => {
		const { root, space } = await mount(`/app/c/${HQ}/manage/category/build`);
		const page = await openPage(root, "Category settings");

		buttonNamed(page, /^Category permissions/)?.click();

		const permissions = await openPage(root, "Category permissions");

		expect(document.querySelector("[data-full-screen-sheet]")).toBeNull();
		await expectNoLayoutIssues(permissions);

		permissions
			.querySelector<HTMLElement>('[data-override-target="members"]')
			?.click();

		const members = await openPage(root, "Members");

		await until(() => !!overrideRow(members, "voice.speak"));
		expect(members.textContent).not.toContain("Remove override");
		chooseOverride(members, "channel.view", "Deny");
		await until(() => overrideState(members, "channel.view") === "deny");
		backFrom(root);

		await until(() =>
			location.pathname.endsWith("/manage/category-permissions/build"),
		);

		await settledActive(root);
		buttonNamed(permissions, "Add")?.click();

		const picker = await openPage(root, "Add role or member");

		await until(() => picker.querySelector("[data-audience-picker]") !== null);
		pick(picker, "Moderators");

		const mods = await openPage(root, "Moderators");

		await until(() => !!overrideRow(mods, "channel.view"));
		chooseOverride(mods, "channel.view", "Allow");
		await until(() => overrideState(mods, "channel.view") === "allow");
		backFrom(root);

		await until(() =>
			location.pathname.endsWith("/manage/category-permissions/build"),
		);

		await settledActive(root);

		expect(
			permissions.querySelector('[data-override-target="members"]')
				?.textContent,
		).toContain("1 denied");

		backFrom(root);
		await until(() => location.pathname.endsWith("/manage/category/build"));
		await settledActive(root);
		await saveFromBar(page);

		const build = () => {
			return (space.categories.value() ?? []).find(
				(category) => category.rkey === "build",
			);
		};

		await until(() => build()?.private === true);

		expect(build()?.permissionOverrides).toEqual([
			{ role: "members", allow: [], deny: ["channel.view"] },
			{ role: "mods", allow: ["channel.view"], deny: [] },
		]);

		await until(
			() =>
				!!build()?.channels.length &&
				!!build()?.channels.every((channel) => {
					const served = space.channelBySlug(channelSlug(channel));

					return (
						served?.private === true && !served.permissionOverrides?.length
					);
				}),
		);

		await until(() => !barShown(page));
	});

	it("creates a private category whose new channels inherit its audience", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create category");

		const page = await openPage(root, "Create new category");

		await until(() => !dialogNamed("Colibri HQ"));
		await wait(300);
		await expectNoLayoutIssues(page);
		typeInto(field(page, "Category name") as HTMLInputElement, "Events");
		toggle(page, "Make category private?")?.click();
		await until(() => !!buttonNamed(page, "Next"));
		buttonNamed(page, "Next")?.click();
		await until(() => page.querySelector("[data-audience-picker]") !== null);
		pick(page, "Moderators");
		await until(() => !!buttonNamed(page, "Create"));
		buttonNamed(page, "Create")?.click();
		await until(() => !!categoryHeader(root, "Events"));
		await until(() => location.pathname === `/app/c/${HQ}`);
		await wait(600);

		const drawer = await openDrawerFor(
			categoryHeader(root, "Events") as HTMLElement,
			"Events",
		);

		buttonNamed(drawer, "Create channel")?.click();

		const create = await openPage(root, "Create new channel");

		await until(() => !!toggle(create, "Make channel private?"));

		expect(
			toggle(create, "Make channel private?")?.getAttribute("aria-checked"),
		).toBe("false");

		typeInto(field(create, "Channel name") as HTMLInputElement, "schedule");
		await until(() => !!buttonNamed(create, "Create"));
		buttonNamed(create, "Create")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) => channel.name === "schedule",
			),
		);

		const created = (space.channels.value() ?? []).find(
			(channel) => channel.name === "schedule",
		);

		const events = (space.categories.value() ?? []).find(
			(category) => category.name === "Events",
		);

		expect(created?.category).toBe(events?.rkey);
		expect(events?.private).toBe(true);
		expect(created?.permissionOverrides ?? []).toEqual([]);
		expect(created?.private).toBe(true);
	});

	it("starts fresh when creating another category", async () => {
		const { root, space } = await mount(`/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create category");

		const page = await openPage(root, "Create new category");

		typeInto(field(page, "Category name") as HTMLInputElement, "Events");
		buttonNamed(page, "Create")?.click();

		await until(() =>
			(space.categories.value() ?? []).some(
				(category) => category.name === "Events",
			),
		);

		await until(() => location.pathname === `/app/c/${HQ}`);

		await openSpaceMenuEntry(root, "Create category");

		const next = await openPage(root, "Create new category");

		expect((field(next, "Category name") as HTMLInputElement).value).toBe("");
	});

	it("deletes a category from its settings and keeps its channels", async () => {
		const { root, space } = await mount(`/app/c/${HQ}/manage/category/testing`);
		const page = await openPage(root, "Category settings");

		buttonNamed(page, "Delete category")?.click();
		await until(() => !!dialogNamed("Delete Testing?"));

		const confirm = dialogNamed("Delete Testing?") as HTMLElement;

		await wait(300);
		await expectNoLayoutIssues(confirm);
		buttonNamed(confirm, "Delete category")?.click();

		await until(
			() =>
				!(space.categories.value() ?? []).some(
					(category) => category.rkey === "testing",
				),
		);

		expect(space.channelBySlug("typing")?.category).toBeUndefined();
		await until(() => location.pathname === `/app/c/${HQ}`);
		await until(() => !!channelRow(root, "typing"));
	});
});

describe("desktop channel admin", () => {
	afterAll(async () => {
		await browser.viewport(402, 874);
	});

	const mountDesktop = async (path: string) => {
		setLatency(0);
		await browser.viewport(1440, 900);
		history.replaceState(null, "", path);

		const store = createDataStore(createMockSource({ live: false }));

		host = document.createElement("div");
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

		await until(() => !!store.communities.value());

		const community = store.communities
			.value()
			?.find((entry) => entry.did === HQ);

		if (!community) throw new Error("hq missing");

		return { store, space: store.space(community) };
	};

	const settledDialog = async (title: string) => {
		await until(() => !!dialogNamed(title));
		await wait(400);

		return dialogNamed(title) as HTMLElement;
	};

	it("saves No category from the desktop category select", async () => {
		const { space } = await mountDesktop(`/app/c/${HQ}/manage/channel/design`);
		const category = browser.getByRole("button", { name: /Category/ });

		await category.click();
		await browser.getByRole("option", { name: "No category" }).click();
		await expect.element(category).toMatchTextContent("No category");
		expect(space.channelBySlug("design")?.category).toBe("build");
		await browser.getByRole("button", { name: "Save", exact: true }).click();
		await until(() => !barShown(document));
		expect(space.channelBySlug("design")).toBeDefined();
		expect(space.channelBySlug("design")?.category).toBeUndefined();
	});

	it("creates a private channel in a small modal on both steps", async () => {
		const { space } = await mountDesktop(`/app/c/${HQ}/manage/channel/new`);
		const details = await settledDialog("Create new channel");

		expect(details.offsetWidth).toBe(440);
		expect(details.querySelector("[data-modal-page]")).toBeNull();
		await expectNoLayoutIssues(details);
		typeInto(field(details, "Channel name") as HTMLInputElement, "launch-room");
		toggle(details, "Make channel private?")?.click();
		await until(() => !!buttonNamed(details, "Next"));
		buttonNamed(details, "Next")?.click();

		const audience = await settledDialog("Add members and roles");

		await until(
			() => audience.querySelector("[data-audience-picker]") !== null,
		);

		await wait(400);
		expect(audience.offsetWidth).toBe(440);
		expect(audience.querySelector("[data-modal-back]")).not.toBeNull();
		await expectNoLayoutIssues(audience);
		pick(audience, "Moderators");
		await until(() => !!buttonNamed(audience, "Create"));
		buttonNamed(audience, "Create")?.click();

		await until(() =>
			(space.channels.value() ?? []).some(
				(channel) => channel.name === "launch-room",
			),
		);

		const created = (space.channels.value() ?? []).find(
			(channel) => channel.name === "launch-room",
		);

		expect(created?.private).toBe(true);

		await until(() =>
			location.pathname.endsWith(
				`/${channelSlug(created ?? { space: "x" as never })}`,
			),
		);
	});

	it("creates a private category in a small modal on both steps", async () => {
		const { space } = await mountDesktop(`/app/c/${HQ}/manage/category/new`);
		const details = await settledDialog("Create new category");

		expect(details.offsetWidth).toBe(440);
		expect(details.querySelector("[data-modal-page]")).toBeNull();
		await expectNoLayoutIssues(details);
		typeInto(field(details, "Category name") as HTMLInputElement, "Events");
		toggle(details, "Make category private?")?.click();
		await until(() => !!buttonNamed(details, "Next"));
		buttonNamed(details, "Next")?.click();

		const audience = await settledDialog("Add members and roles");

		await until(
			() => audience.querySelector("[data-audience-picker]") !== null,
		);

		await wait(400);
		expect(audience.offsetWidth).toBe(440);
		expect(audience.querySelector("[data-modal-back]")).not.toBeNull();
		await expectNoLayoutIssues(audience);
		expect(buttonNamed(audience, "Skip")).toBeDefined();
		pick(audience, "Moderators");
		await until(() => !!buttonNamed(audience, "Create"));
		buttonNamed(audience, "Create")?.click();

		await until(() =>
			(space.categories.value() ?? []).some(
				(category) => category.name === "Events",
			),
		);

		const events = (space.categories.value() ?? []).find(
			(category) => category.name === "Events",
		);

		expect(events?.permissionOverrides).toContainEqual({
			role: "mods",
			allow: ["channel.view"],
			deny: [],
		});

		await until(() => !location.pathname.includes("/manage/"));
		await until(() => !document.querySelector('[role="dialog"]'));
	});
});
