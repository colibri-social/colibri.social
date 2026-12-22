import { afterEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { channelSlug } from "../../data/ids";
import {
	DEV_PATH,
	HQ,
	mainEditor,
	mount,
	TEXT,
	until,
	wait,
} from "../../screens/channel/desktop-test-kit";

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.removeItem(DEVICE_KEYS.shortcutOverrides);
});

const path = (slug: string) => {
	return `/app/c/${HQ}/${TEXT}/${slug}`;
};

const mac = /Mac|iPhone|iPad/.test(
	window.navigator.platform || window.navigator.userAgent,
);

const mod = mac ? "Meta" : "Control";

const nextSpace = "{Control>}{Alt>}{ArrowDown}{/Alt}{/Control}";
const previousSpace = "{Control>}{Alt>}{ArrowUp}{/Alt}{/Control}";
const next = "{Alt>}{ArrowDown}{/Alt}";
const previous = "{Alt>}{ArrowUp}{/Alt}";

it("switches from the editor and a focused message, skips voice and preserves drafts", async () => {
	await mount();
	await userEvent.click(mainEditor());
	await userEvent.keyboard("keep this");
	await userEvent.keyboard(previous);
	await expect.poll(() => location.pathname).toBe(path("design"));
	await until(() => !!mainEditor() && document.activeElement === mainEditor());
	await userEvent.keyboard("{Escape}");
	await until(() => !!document.activeElement?.matches("[data-message]"));
	await userEvent.keyboard(next);
	await expect.poll(() => location.pathname).toBe(DEV_PATH);
	await until(() => mainEditor()?.textContent === "keep this");
	await userEvent.keyboard(next);

	await expect
		.poll(() => location.pathname)
		.toMatch(/\.text\/(mod-room|typing)$/);
});

it("wraps in sidebar order and follows the Space order both ways", async () => {
	const { store } = await mount(path("general"));

	for (const slug of ["releases", "announcements", "welcome", "mutations"]) {
		await userEvent.keyboard(previous);
		await expect.poll(() => location.pathname).toBe(path(slug));
	}

	await userEvent.keyboard(next);
	await expect.poll(() => location.pathname).toBe(path("welcome"));

	const spaces = store.communities.value() ?? [];
	const index = spaces.findIndex((space) => space.did === HQ);
	const other = spaces[(index + 1) % spaces.length];

	await userEvent.keyboard(nextSpace);
	await expect.poll(() => location.pathname).toContain(other.did);
	await userEvent.keyboard(previousSpace);
	await expect.poll(() => location.pathname).toBe(path("welcome"));
});

it("restores the remembered voice stage like clicking the Space", async () => {
	const { store } = await mount();

	await userEvent.keyboard(nextSpace);
	await expect.poll(() => location.pathname).not.toContain(HQ);
	store.setLastChannel(HQ, "lounge");
	await userEvent.keyboard(previousSpace);

	await expect
		.poll(() => location.pathname)
		.toBe(`/app/c/${HQ}/social.colibri.beta.channel.voice/lounge`);
});

it("filters unread channels and mentions across Spaces, skipping muted targets", async () => {
	const { store } = await mount();
	const communities = store.communities.value() ?? [];
	const other = communities.find((entry) => entry.did !== HQ);

	if (!other) throw new Error("Missing second Space");

	const remote = store.space(other);

	await until(() => !!remote.channels.value()?.length);

	const target = remote.channels
		.value()
		?.find((channel) => channel.type === TEXT);

	if (!target) throw new Error("Missing text channel");

	for (const entry of communities) {
		vi.spyOn(store.space(entry), "unread").mockImplementation((slug) => ({
			hasUnread: entry.did === HQ && ["general", "design"].includes(slug),
			mentions: entry.did === other.did && slug === channelSlug(target) ? 1 : 0,
		}));
	}

	vi.spyOn(store, "isMuted").mockImplementation((ref) =>
		ref.endsWith("/design"),
	);

	const rail = document.querySelector<HTMLElement>(
		`[data-rail-id="${HQ}"] [data-rail-focusable]`,
	);

	if (!rail) throw new Error("Missing Space rail");

	rail.focus();
	await userEvent.keyboard("{Alt>}{Shift>}{ArrowUp}{/Shift}{/Alt}");
	await expect.poll(() => location.pathname).toBe(path("general"));

	expect(store.communities.value()?.map((space) => space.did)).toEqual(
		communities.map((space) => space.did),
	);

	await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}");
	expect(location.pathname).toBe(path("general"));

	const mention = `{${mod}>}{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}{/${mod}}`;

	store.spaceNotifications.setMuted(other.did, true);
	await userEvent.keyboard(mention);
	expect(location.pathname).toBe(path("general"));
	store.spaceNotifications.setMuted(other.did, false);
	await userEvent.keyboard(mention);

	await expect
		.poll(() => location.pathname)
		.toBe(`/app/c/${other.did}/${TEXT}/${channelSlug(target)}`);

	await userEvent.keyboard("{Alt>}{Shift>}{ArrowDown}{/Shift}{/Alt}");
	await expect.poll(() => location.pathname).toBe(path("general"));

	await userEvent.keyboard(
		`{${mod}>}{Alt>}{Shift>}{ArrowUp}{/Shift}{/Alt}{/${mod}}`,
	);

	await expect.poll(() => location.pathname).toContain(other.did);
});

it("opens settings once and leaves navigation alone behind the dialog", async () => {
	await mount();
	await userEvent.keyboard(`{${mod}>},{/${mod}}`);
	await expect.poll(() => location.pathname).toBe("/app/settings");
	await until(() => !!document.querySelector("[role=dialog]"));
	await userEvent.keyboard(next);
	expect(location.pathname).toBe("/app/settings");
	await userEvent.keyboard("{Escape}");
	await expect.poll(() => location.pathname).toBe(DEV_PATH);
});

it("opens the shortcut reference with the active bindings and leaves the draft intact", async () => {
	localStorage.setItem(
		DEVICE_KEYS.shortcutOverrides,
		JSON.stringify({
			"message.reply": [{ key: "x" }, { code: "KeyQ" }],
			"message.forward": [],
		}),
	);

	await mount();
	await userEvent.click(mainEditor());
	await userEvent.keyboard(`Draft{${mod}>}/{/${mod}}`);

	const guide = () => {
		return document.querySelector('[role="dialog"]');
	};

	await until(() => !!guide());

	expect(location.pathname).toBe(DEV_PATH);
	expect(guide()?.querySelector("[data-settings-page]")).toBeNull();

	const row = (label: string) => {
		return Array.from(guide()?.querySelectorAll("dt") ?? []).find(
			(item) => item.textContent === label,
		)?.nextElementSibling;
	};

	expect(row("Reply to the focused message")?.textContent).toContain(
		"KeyQ (physical)",
	);

	expect(
		row("Reply to the focused message")?.querySelector("kbd")?.textContent,
	).toBe("X");

	expect(row("Forward the focused message")?.textContent).toBe("Disabled");

	expect(row("Next channel")?.textContent).toContain(
		`${mac ? "Option" : "Alt"} + Down arrow`,
	);

	await userEvent.keyboard("{Escape}");
	await until(() => !guide() && document.activeElement === mainEditor());
	expect(mainEditor().textContent).toBe("Draft");

	await userEvent.keyboard("{Escape}");
	await until(() => !!document.activeElement?.matches("[data-message]"));

	const message = document.activeElement;

	await userEvent.keyboard(`{${mod}>}/{/${mod}}`);
	await until(() => !!guide());
	await userEvent.keyboard("{Escape}");
	await until(() => !guide() && document.activeElement === message);
});

it("uses stored bindings instead of hardcoded navigation and settings keys", async () => {
	localStorage.setItem(
		DEVICE_KEYS.shortcutOverrides,
		JSON.stringify({
			"channel.previous": [{ key: "F2" }],
			"settings.open": [],
		}),
	);

	await mount();
	await userEvent.keyboard(previous);
	await userEvent.keyboard(`{${mod}>},{/${mod}}`);
	expect(location.pathname).toBe(DEV_PATH);
	await userEvent.keyboard("{F2}");
	await expect.poll(() => location.pathname).toBe(path("design"));
});

it("moves the rail before changing routes and accepts a quick reversal", async () => {
	const { store } = await mount();
	const spaces = store.communities.value() ?? [];
	const index = spaces.findIndex((space) => space.did === HQ);

	const selected = () => {
		return document
			.querySelector('[data-rail-id] [aria-current="page"]')
			?.closest<HTMLElement>("[data-rail-id]")?.dataset.railId;
	};

	const move = (key: string, repeat = false) => {
		return window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				ctrlKey: true,
				altKey: true,
				cancelable: true,
				repeat,
			}),
		);
	};

	move("ArrowDown");
	expect(selected()).toBe(spaces[(index + 1) % spaces.length].did);
	expect(location.pathname).toBe(DEV_PATH);
	expect(move("ArrowDown", true)).toBe(false);
	move("ArrowUp");
	expect(selected()).toBe(HQ);
	await wait(500);
	expect(location.pathname).toBe(DEV_PATH);
});
