import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
	articleWithText,
	main,
	menuItem,
	mount,
	rightClick,
	send,
	until,
	wait,
} from "./desktop-test-kit";
import {
	buttonIn,
	byKey,
	closeMenu,
	dialogWith,
	findArticle,
	HQ_PATH,
	holdShift,
	openMenu,
	resetMessageActions,
	SOLID,
	waitDialogsClosed,
} from "./message-actions-test-kit";

afterEach(resetMessageActions);

describe("message link actions", () => {
	it("offers open and copy link when right-clicking a link", async () => {
		await mount();

		const article = await findArticle("Signals docs");

		const link = article.querySelector<HTMLAnchorElement>(
			`a[href="${SOLID}"]`,
		) as HTMLAnchorElement;

		const writeText = vi
			.spyOn(navigator.clipboard, "writeText")
			.mockResolvedValue();

		await userEvent.click((await openMenu(link, "Copy link")) as HTMLElement);
		await until(() => writeText.mock.calls.length > 0);
		expect(writeText).toHaveBeenCalledWith(SOLID);
		await waitDialogsClosed();
		await userEvent.click((await openMenu(link, "Open link")) as HTMLElement);
		await until(() => !!document.querySelector("[data-link-warning]"));

		expect(document.querySelector("[data-link-warning-url]")?.textContent).toBe(
			SOLID,
		);

		await userEvent.keyboard("{Escape}");
		await waitDialogsClosed();

		const body = article.querySelector<HTMLElement>(
			"[data-message-header]",
		) as HTMLElement;

		await openMenu(body, "Copy text");
		expect(menuItem("Open link")).toBeUndefined();
		expect(menuItem("Copy link")).toBeUndefined();
		await closeMenu();
	});

	it("copies text with facets as HTML and plain text", async () => {
		await mount();

		const article = await findArticle("Signals docs");
		const write = vi.spyOn(navigator.clipboard, "write").mockResolvedValue();

		await userEvent.click(
			(await openMenu(article, "Copy text")) as HTMLElement,
		);

		await until(() => write.mock.calls.length > 0);

		const item = write.mock.calls[0]?.[0]?.[0] as ClipboardItem;

		expect([...item.types].sort()).toEqual(["text/html", "text/plain"]);

		const html = await (await item.getType("text/html")).text();

		expect(html).toContain("data-colibri-message");

		const plain = await (await item.getType("text/plain")).text();

		expect(plain).toContain("Signals docs for anyone new to Solid");
	});
});

describe("message moderation", () => {
	it("confirms before hiding, and Shift skips the confirmation", async () => {
		await mount();

		const first = await findArticle("Heads up: the beta API");
		const firstKey = first.getAttribute("data-message-key");

		await userEvent.click(
			(await openMenu(first, "Hide message")) as HTMLElement,
		);

		await until(() => !!dialogWith("Hide message?"));
		expect(first.querySelector("[data-hidden-message]")).toBeNull();
		await wait(200);

		await userEvent.click(
			buttonIn(
				dialogWith("Hide message?") as HTMLElement,
				"Hide message",
			) as HTMLElement,
		);

		await until(
			() => !!byKey(firstKey)?.querySelector("[data-hidden-message]"),
		);

		await waitDialogsClosed();

		const second = await findArticle("Signals docs");
		const secondKey = second.getAttribute("data-message-key");
		const item = await openMenu(second, "Hide message");

		holdShift(true);
		await userEvent.click(item as HTMLElement);
		holdShift(false);

		await until(
			() => !!byKey(secondKey)?.querySelector("[data-hidden-message]"),
		);

		expect(dialogWith("Hide message?")).toBeUndefined();
	});

	it("deletes from the context menu without asking while Shift is held", async () => {
		await mount();

		const article = await send("Shift deletes me");
		const item = await openMenu(article, "Delete message");

		holdShift(true);
		await userEvent.click(item as HTMLElement);
		holdShift(false);
		await until(() => !articleWithText(main(), "Shift deletes me"));
		expect(dialogWith("Delete message?")).toBeUndefined();
	});
});

describe("message menu extras", () => {
	it("shows the developer submenu only in developer mode", async () => {
		const { store } = await mount();
		const article = await findArticle("Signals docs");

		await openMenu(article, "Copy text");
		expect(menuItem("Developer mode")).toBeUndefined();
		await closeMenu();
		store.setControls({ developerMode: true });

		const trigger = (await openMenu(article, "Developer mode")) as HTMLElement;

		expect(trigger).toBeTruthy();
		trigger.focus();
		await userEvent.keyboard("{ArrowRight}");
		await until(() => !!menuItem("Show on PDSls"));

		const opened = vi.spyOn(window, "open").mockReturnValue(null);

		await userEvent.click(menuItem("Show on PDSls") as HTMLElement);
		expect(opened).toHaveBeenCalledTimes(1);

		expect(opened.mock.calls[0]?.[0]).toMatch(
			/^https:\/\/pdsls\.dev\/at:\/\/.*social\.colibri\.beta\.message/,
		);

		opened.mockRestore();
		await waitDialogsClosed();
		expect(dialogWith("Debug information")).toBeUndefined();
	});

	it("reacts directly from the four shortcuts above Add Reaction", async () => {
		await mount();

		const article = await send("Quick reaction target");
		const key = article.getAttribute("data-message-key");

		rightClick(article);

		const menu = page.getByRole("menu", { name: "Message options" });
		const items = menu.getByRole("menuitem");

		const quick = menu
			.getByRole("group", { name: "Quick reactions" })
			.getByRole("menuitem");

		await expect.element(items.nth(4)).toHaveTextContent("Add Reaction");
		expect(quick.elements()).toHaveLength(4);

		const emoji = quick
			.first()
			.element()
			.getAttribute("aria-label")
			?.replace("React with ", "");

		await quick.first().click();

		await expect
			.poll(() => byKey(key)?.querySelector(`[data-reaction="${emoji}"]`))
			.toBeTruthy();

		await expect.element(menu).not.toBeInTheDocument();

		expect(
			page.getByRole("dialog", { name: "Add a reaction" }).query(),
		).toBeNull();
	});

	it("adds a reaction to a fresh message from its context menu", async () => {
		await mount();

		const article = await send("React to this message");
		const key = article.getAttribute("data-message-key");

		expect(article.querySelector("[data-reaction]")).toBeNull();

		const rect = article.getBoundingClientRect();
		const x = 120;

		await userEvent.click(article, { button: "right", position: { x, y: 10 } });

		await page
			.getByRole("menuitem", { name: "Add Reaction", exact: true })
			.click();

		const picker = page.getByRole("dialog", { name: "Add a reaction" });

		const search = picker.getByLabelText("Search emoji");

		await expect.element(search).toHaveFocus();
		expect(document.querySelector('[role="menu"]')).toBeNull();

		await expect
			.poll(() =>
				Math.abs(
					picker.element().getBoundingClientRect().left - (rect.left + x),
				),
			)
			.toBeLessThan(3);

		await userEvent.keyboard("fire");
		await picker.getByRole("button", { name: "fire", exact: true }).click();

		await expect
			.poll(() => byKey(key)?.querySelector('[data-reaction="🔥"]'))
			.toBeTruthy();
	});

	it("omits developer mode, replies and reactions for a message from before the move to Spaces", async () => {
		const { store, source } = await mount();

		store.setControls({ developerMode: true });

		const article = await findArticle("Signals docs");

		const view = source.world.spaces
			.flatMap((space) => space.channels)
			.flatMap((channel) => channel.messages ?? [])
			.find((message) => message.text.includes("Signals docs"));

		if (!view) throw new Error("Missing the Signals docs message");

		source.emit({
			$type: "messageEvent",
			event: "update",
			channel: view.channel,
			message: { ...view, legacy: true },
		});

		await wait(100);
		await openMenu(article, "Copy text");
		expect(menuItem("Developer mode")).toBeUndefined();
		expect(menuItem("Reply")).toBeUndefined();
		expect(menuItem("Add Reaction")).toBeUndefined();

		expect(
			page.getByRole("group", { name: "Quick reactions" }).query(),
		).toBeNull();

		await closeMenu();
	});

	it("saves and removes a GIF", async () => {
		const { source } = await mount(HQ_PATH("general"));

		await findArticle("gif time");

		const article = () => {
			return articleWithText(main(), "gif time") as HTMLElement;
		};

		await userEvent.click(
			(await openMenu(article(), "Save GIF")) as HTMLElement,
		);

		await until(() => source.gifFavorites().length === 1);
		await waitDialogsClosed();

		await userEvent.click(
			(await openMenu(article(), "Remove saved GIF")) as HTMLElement,
		);

		await until(() => source.gifFavorites().length === 0);
	});
});
