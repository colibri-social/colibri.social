import { DEFAULT_COMPOSER } from "@colibri-social/sdk/preferences";
import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	DEV_PATH,
	main,
	mainEditor,
	menuItem,
	mount,
	TEXT,
	until,
	wait,
	yesterdayAt,
} from "./desktop-test-kit";
import {
	buttonIn,
	centerOf,
	closeMenu,
	findArticle,
	frames,
	moveWithoutBoundaryEvents,
	OWLS,
	openMenu,
	resetMessageActions,
	rowBelow,
	scrollerOfMain,
	scrollUnder,
	typeInComposer,
	visibleToolbarRows,
} from "./message-actions-test-kit";

afterEach(resetMessageActions);

describe("message toolbar", () => {
	it("builds quick reactions from emoji usage", async () => {
		await mount(DEV_PATH, {
			composer: {
				...DEFAULT_COMPOSER,
				emojiUsage: { "🦜": { count: 3, lastUsed: Date.now() } },
			},
		});

		const article = await findArticle("Signals docs");

		await userEvent.hover(article);
		await until(() => !!article.querySelector("[data-message-toolbar]"));

		const toolbar = article.querySelector(
			"[data-message-toolbar]",
		) as HTMLElement;

		const labels = Array.from(toolbar.querySelectorAll("button"))
			.map((button) => button.getAttribute("aria-label"))
			.filter((label) => label?.startsWith("React with"));

		expect(labels[0]).toBe("React with 🦜");
		expect(labels).toHaveLength(3);
	});

	it("keeps the quick reaction order until the pointer leaves the message", async () => {
		const now = Date.now();

		await mount(DEV_PATH, {
			composer: {
				...DEFAULT_COMPOSER,
				emojiUsage: {
					"🦜": { count: 1, lastUsed: now - 1000 },
					"🐢": { count: 1, lastUsed: now - 2000 },
				},
			},
		});

		const article = await findArticle("Signals docs");

		await userEvent.hover(article);
		await until(() => !!article.querySelector("[data-message-toolbar]"));

		const quickLabels = () => {
			return Array.from(
				article.querySelectorAll("[data-message-toolbar] button"),
			)
				.map((button) => button.getAttribute("aria-label"))
				.filter((label) => label?.startsWith("React with"));
		};

		expect(quickLabels().slice(0, 2)).toEqual([
			"React with 🦜",
			"React with 🐢",
		]);

		(buttonIn(article, "React with 🐢") as HTMLElement).click();

		await until(() =>
			Array.from(article.querySelectorAll("[aria-pressed='true']")).some(
				(pill) => pill.textContent?.includes("🐢"),
			),
		);

		await wait(100);

		expect(quickLabels().slice(0, 2)).toEqual([
			"React with 🦜",
			"React with 🐢",
		]);

		article.dispatchEvent(new PointerEvent("pointerleave"));
		await until(() => quickLabels()[0] === "React with 🐢");
	});

	it("drops the keyboard toolbar reveal once the mouse moves", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");
		const second = await findArticle("Same link without the card");

		await userEvent.hover(first);
		await until(() => !!first.querySelector("[data-message-toolbar]"));

		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		first.focus();

		await until(() => first.hasAttribute("data-keyboard-focus"));
		await userEvent.hover(second);

		await expect
			.poll(() => first.hasAttribute("data-keyboard-focus"))
			.toBe(false);
	});

	it("hides reply where the viewer can't post", async () => {
		await mount(`/app/c/${OWLS}/${TEXT}/prompts`);

		const article = main().querySelector<HTMLElement>(
			"article[data-message-key]",
		) as HTMLElement;

		await openMenu(article, "Forward");
		expect(menuItem("Reply")).toBeUndefined();
		await closeMenu();
		await userEvent.hover(article);
		await until(() => !!article.querySelector("[data-message-toolbar]"));

		expect(
			buttonIn(
				article.querySelector("[data-message-toolbar]") as HTMLElement,
				"Reply",
			),
		).toBeUndefined();
	});

	it("keeps reactions where the viewer can't post", async () => {
		await mount(`/app/c/${OWLS}/${TEXT}/prompts`);

		const article = await findArticle("Lanterns");

		await userEvent.hover(article);
		await until(() => !!article.querySelector("[data-message-toolbar]"));

		const toolbar = article.querySelector(
			"[data-message-toolbar]",
		) as HTMLElement;

		expect(buttonIn(toolbar, "Add reaction")).toBeTruthy();

		const bar = article.querySelector("[data-reaction-bar]") as HTMLElement;

		expect(
			bar.querySelector<HTMLButtonElement>("[data-reaction]")?.disabled,
		).toBe(false);
	});
});

const quickReactionIn = (article: HTMLElement) => {
	return Array.from(
		article.querySelectorAll<HTMLElement>("[data-message-toolbar] button"),
	).find((button) =>
		button.getAttribute("aria-label")?.startsWith("React with"),
	) as HTMLElement;
};

const expectOnlyToolbarOn = async (article: HTMLElement | null) => {
	await until(() => {
		const rows = visibleToolbarRows();

		return article ? rows.length === 1 && rows[0] === article : !rows.length;
	});
};

const hoverWithToolbar = async (article: HTMLElement) => {
	await userEvent.hover(article);
	await expectOnlyToolbarOn(article);

	return centerOf(article);
};

describe("one toolbar at a time", () => {
	it("moves the toolbar to the next hovered row after reacting", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");
		const next = rowBelow(first);

		await hoverWithToolbar(first);
		await userEvent.click(quickReactionIn(first));
		await until(() => !!first.querySelector("[aria-pressed='true']"));
		await userEvent.hover(next);
		await expectOnlyToolbarOn(next);
	});

	it("keeps the picker row's toolbar until the pointer moves on another row", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");
		const next = rowBelow(first);

		await hoverWithToolbar(first);
		await userEvent.click(buttonIn(first, "Add reaction") as HTMLElement);
		await until(() => !!document.querySelector("[data-emoji-picker]"));
		await userEvent.hover(next, { position: { x: 20, y: 10 } });
		await wait(100);

		expect(document.querySelector("[data-emoji-picker]")).not.toBeNull();
		expect(visibleToolbarRows()).toEqual([first]);

		await userEvent.keyboard("{Escape}");
		await until(() => !document.querySelector("[data-emoji-picker]"));

		expect(visibleToolbarRows().length).toBeLessThanOrEqual(1);

		await userEvent.hover(
			next.querySelector("[data-message-content]") as HTMLElement,
		);

		await expectOnlyToolbarOn(next);
	});

	it("hands the toolbar to the row scrolled under a resting pointer", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");
		const next = rowBelow(first);
		const point = await hoverWithToolbar(first);

		await scrollUnder(next, point);

		expect(visibleToolbarRows().length).toBeLessThanOrEqual(1);

		await expectOnlyToolbarOn(next);
		await wait(300);

		expect(visibleToolbarRows()).toEqual([next]);
	});

	it("hands the toolbar over on scroll while focus stays in the reacted row", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");
		const next = rowBelow(first);

		await hoverWithToolbar(first);
		await userEvent.click(quickReactionIn(first));
		await until(() => !!first.querySelector("[aria-pressed='true']"));
		first.focus();

		const point = await hoverWithToolbar(first);

		expect(first.contains(document.activeElement)).toBe(true);

		await scrollUnder(next, point);

		expect(visibleToolbarRows().length).toBeLessThanOrEqual(1);

		await expectOnlyToolbarOn(next);
	});

	it("keeps the toolbar on the row whose picker is open through a scroll", async () => {
		await mount(DEV_PATH);

		const first = await findArticle("Signals docs");

		await hoverWithToolbar(first);
		await userEvent.click(buttonIn(first, "Add reaction") as HTMLElement);
		await until(() => !!document.querySelector("[data-emoji-picker]"));
		scrollerOfMain().scrollTop -= 40;
		await wait(200);

		expect(visibleToolbarRows()).toEqual([first]);
		await userEvent.keyboard("{Escape}");
	});

	it("shows no toolbar once a day divider sits under the pointer", async () => {
		await mount(DEV_PATH, undefined, undefined, yesterdayAt(18, 45));

		const first = await findArticle("Signals docs");
		const point = await hoverWithToolbar(first);

		const divider = main().querySelector<HTMLElement>(
			"[data-day-divider]",
		) as HTMLElement;

		await scrollUnder(divider, point);
		await expectOnlyToolbarOn(null);
	});

	describe("without boundary events after a scroll, as in WebKit", () => {
		it("moves the toolbar to the row scrolled under the pointer", async () => {
			await mount(DEV_PATH);
			await userEvent.hover(mainEditor());

			const first = await findArticle("Signals docs");
			const next = rowBelow(first);
			const point = centerOf(first);

			moveWithoutBoundaryEvents(first, point);
			await expectOnlyToolbarOn(first);
			await scrollUnder(next, point);
			await expectOnlyToolbarOn(next);
		});

		it("drops a stale hover once the pointer reaches another row", async () => {
			await mount(DEV_PATH);
			await userEvent.hover(mainEditor());

			const first = await findArticle("Signals docs");
			const next = rowBelow(first);
			const point = centerOf(first);

			moveWithoutBoundaryEvents(first, point);
			await expectOnlyToolbarOn(first);
			typeInComposer();
			await expectOnlyToolbarOn(null);
			await scrollUnder(next, point);
			moveWithoutBoundaryEvents(next, { x: point.x + 4, y: point.y });
			await frames(2);

			expect(visibleToolbarRows()).toEqual([next]);
		});
	});
});
