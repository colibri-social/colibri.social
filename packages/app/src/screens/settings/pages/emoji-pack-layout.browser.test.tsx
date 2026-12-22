import type { EmojiPackView } from "@colibri-social/sdk/emoji";
import { createSignal, type JSX, Show } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { expectNoLayoutIssues } from "../../../../../ui/src/foundations/layout-test";
import { packCollapseKey } from "../../admin/emoji-pack/pack-collapse";
import { type SettingsNav, SettingsNavContext } from "../nav";
import EmojiPackPage from "./emoji-pack";
import EmojiPacksPage from "./emoji-packs";
import { setEditingPack } from "./own-emoji";
import { cleanup, mountPage } from "./page-test-kit";

afterEach(() => {
	cleanup();
	setEditingPack(undefined);
	localStorage.clear();
});

const until = async (check: () => boolean, timeout = 8000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) {
			throw new Error("condition never held");
		}

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const mountWithNav = async (
	view: () => JSX.Element,
	size?: { width: number; height: number },
) => {
	const nav: SettingsNav = { open: vi.fn(), back: vi.fn() };

	const mounted = await mountPage(
		() => (
			<SettingsNavContext.Provider value={nav}>
				{view()}
			</SettingsNavContext.Provider>
		),
		size,
	);

	return { ...mounted, nav };
};

type Store = Awaited<ReturnType<typeof mountWithNav>>["store"];

const image = (name: string) => {
	return new File([new Uint8Array([137, 80, 78, 71])], `${name}.png`, {
		type: "image/png",
	});
};

const packOf = async (store: Store, name: string, emoji: string[]) => {
	const viewer = store.viewer.did;
	const ids: string[] = [];

	for (const entry of emoji) {
		const uploaded = await store.emoji.upload({
			community: viewer,
			name: entry,
			file: image(entry),
		});

		ids.push(uploaded.id);
	}

	return store.emoji.createPack(viewer, name, ids);
};

const twoPacks = async (store: Store) => {
	const greetings = await packOf(store, "Greetings", ["wave", "hello"]);
	const food = await packOf(store, "Food", ["taco", "ramen"]);

	return { greetings, food };
};

const ownPackNames = (store: Store) => {
	const own = store.emoji.scope(undefined)[0]?.catalog;

	return (own?.packs ?? []).map((pack: EmojiPackView) => pack.name);
};

const checkbox = (name: string) => {
	return document.querySelector<HTMLInputElement>(
		`input[type="checkbox"][aria-label="Include :${name}:"]`,
	);
};

it("reorders own packs and the picker follows the new order", async () => {
	const { store } = await mountWithNav(() => (
		<EmojiPacksPage platform="mobile" />
	));

	const { greetings, food } = await twoPacks(store);

	await until(() => ownPackNames(store).length === 2);
	expect(ownPackNames(store)).toEqual(["Greetings", "Food"]);

	await userEvent.click(page.getByRole("button", { name: "Reorder Packs" }));

	const handle = page.getByRole("button", { name: "Move Food" });

	(handle.element() as HTMLElement).focus();
	await userEvent.keyboard(" ");
	await userEvent.keyboard("{ArrowUp}");
	await userEvent.keyboard(" ");

	await userEvent.click(page.getByRole("button", { name: "Save order" }));

	await expect
		.element(page.getByRole("button", { name: "Reorder Packs" }))
		.toBeVisible();

	expect(store.preferences.emojiPackOrder().slice(0, 2)).toEqual([
		food.id,
		greetings.id,
	]);

	expect(ownPackNames(store)).toEqual(["Food", "Greetings"]);
});

it("collapses other packs in the editor and remembers the choice", async () => {
	const [ready, setReady] = createSignal(false);

	const { store } = await mountWithNav(() => (
		<Show when={ready()}>
			<EmojiPackPage platform="mobile" />
		</Show>
	));

	const { greetings, food } = await twoPacks(store);

	setEditingPack(greetings.id);
	setReady(true);

	await until(() => !!checkbox("wave"));
	expect(checkbox("taco")).toBeNull();

	await userEvent.click(page.getByRole("button", { name: "Show" }));
	await until(() => !!checkbox("taco"));

	expect(localStorage.getItem(packCollapseKey(store.viewer.did, food.id))).toBe(
		"0",
	);

	await userEvent.fill(page.getByLabelText("Search your emoji"), "ta");
	await until(() => !!checkbox("taco"));
	expect(page.getByRole("button", { name: "Hide" }).elements()).toHaveLength(0);
});

it("shows emoji as tiles, two per row, on a wide screen", async () => {
	const { store, host, nav } = await mountWithNav(
		() => <EmojiPacksPage platform="desktop" />,
		{ width: 1024, height: 800 },
	);

	const { food } = await twoPacks(store);

	await until(
		() => document.querySelectorAll('[data-columns="2"]').length === 2,
	);

	const grid = document.querySelector<HTMLElement>('[data-columns="2"]');
	const rows = grid?.querySelectorAll<HTMLElement>("[data-emoji-row]") ?? [];

	expect(rows.length).toBe(2);
	expect(rows[0]?.dataset.variant).toBe("tile");

	expect(rows[0]?.getBoundingClientRect().top).toBe(
		rows[1]?.getBoundingClientRect().top,
	);

	expect(
		page.getByRole("button", { name: "Edit Pack", exact: true }).elements(),
	).toHaveLength(0);

	await userEvent.click(
		page.getByRole("button", { name: `Edit Pack, ${food.name}` }),
	);

	expect(nav.open).toHaveBeenCalledWith("emojiPack");

	await expectNoLayoutIssues(host);
});

it("stacks the tiles in one column on a phone", async () => {
	const { store, host } = await mountWithNav(() => (
		<EmojiPacksPage platform="mobile" />
	));

	await twoPacks(store);

	await until(
		() => document.querySelectorAll('[data-columns="2"]').length === 2,
	);

	const grid = document.querySelector<HTMLElement>('[data-columns="2"]');
	const rows = grid?.querySelectorAll<HTMLElement>("[data-emoji-row]") ?? [];

	expect(rows.length).toBe(2);

	expect(rows[0]?.getBoundingClientRect().left).toBe(
		rows[1]?.getBoundingClientRect().left,
	);

	expect(rows[0]?.getBoundingClientRect().width).toBe(
		grid?.getBoundingClientRect().width,
	);

	await expectNoLayoutIssues(host);
});
