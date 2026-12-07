import { DEFAULT_COMPOSER } from "@colibri-social/sdk/preferences";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import {
	articleWithText,
	DEV_PATH,
	HQ,
	main,
	menuItem,
	mount,
	rightClick,
	send,
	springCard,
	TEXT,
	until,
	wait,
} from "./desktop-test-kit";

const HQ_PATH = (channel: string) => {
	return `/app/c/${HQ}/${TEXT}/${channel}`;
};

const TRAIL = "did:plc:trailheadsclub4i6j8k2m";
const OWLS = "did:plc:nightowlsartclub3e5f7g9h";
const SOLID = "https://docs.solidjs.com/concepts/signals";

const dialogWith = (text: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>(
			"[role='dialog'], [role='alertdialog']",
		),
	).find((dialog) => dialog.textContent?.includes(text));
};

const buttonIn = (scope: ParentNode, name: string) => {
	return Array.from(scope.querySelectorAll<HTMLElement>("button")).find(
		(button) =>
			(button.getAttribute("aria-label") ?? button.textContent?.trim()) ===
			name,
	);
};

const openMenu = async (target: HTMLElement, item: string) => {
	rightClick(target);
	await until(() => !!document.querySelector("[role='menu']"));
	await wait(50);

	return menuItem(item);
};

const closeMenu = async () => {
	await userEvent.keyboard("{Escape}");
	await until(() => !document.querySelector("[role='menu']"));
};

const holdShift = (held: boolean) => {
	return window.dispatchEvent(
		new KeyboardEvent(held ? "keydown" : "keyup", {
			key: "Shift",
			shiftKey: held,
		}),
	);
};

const waitDialogsClosed = () => {
	return until(
		() =>
			!document.querySelector("[role='dialog'], [role='alertdialog']") &&
			!document.querySelector("[role='menu']"),
	);
};

const byKey = (key: string | null) => {
	return main().querySelector<HTMLElement>(
		`article[data-message-key="${key}"]`,
	);
};

const findArticle = async (text: string) => {
	const scroller = main().querySelector<HTMLElement>(
		"[data-message-list-scroller]",
	) as HTMLElement;

	const started = performance.now();

	while (!articleWithText(main(), text)) {
		if (performance.now() - started > 8000) {
			throw new Error(`No message with ${text}`);
		}

		scroller.scrollTop = Math.max(0, scroller.scrollTop - 600);
		await wait(80);
	}

	articleWithText(main(), text)?.scrollIntoView({ block: "center" });
	await wait(200);

	return articleWithText(main(), text) as HTMLElement;
};

afterEach(() => {
	holdShift(false);
	vi.restoreAllMocks();
});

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

describe("link previews", () => {
	it("lets a moderator hide a preview from the dialog", async () => {
		await mount();
		await findArticle("Signals docs");

		const article = () => {
			return articleWithText(main(), "Signals docs") as HTMLElement;
		};

		expect(article().querySelector("[data-link-embed]")).not.toBeNull();

		await userEvent.click(
			(await openMenu(article(), "Link previews")) as HTMLElement,
		);

		await until(() => !!document.querySelector("[data-link-previews]"));

		const dialog = dialogWith("Link previews") as HTMLElement;

		expect(dialog.textContent).toContain("docs.solidjs.com");
		expect(dialog.textContent).toContain("acting as a moderator");
		await wait(200);

		await userEvent.click(
			dialog.querySelector(
				"[data-link-preview-row] [data-switch-control]",
			) as HTMLElement,
		);

		await userEvent.click(buttonIn(dialog, "Save") as HTMLElement);
		await until(() => !article().querySelector("[data-link-embed]"));
	});

	it("removes an own preview straight away with Shift and the close button", async () => {
		await mount(HQ_PATH("announcements"));
		await findArticle("New docs for bridges");

		const article = () => {
			return articleWithText(main(), "New docs for bridges") as HTMLElement;
		};

		await until(() => !!article()?.querySelector("[data-link-embed]"));

		const remove = buttonIn(article(), "Remove link preview") as HTMLElement;

		expect(remove).toBeTruthy();

		remove.dispatchEvent(
			new MouseEvent("click", { bubbles: true, shiftKey: true }),
		);

		await until(() => !article().querySelector("[data-link-embed]"));
		expect(document.querySelector("[data-link-previews]")).toBeNull();
	});

	it("hides a preview in a thread from the close button and saves", async () => {
		await mount();

		const card = await springCard();

		(
			(card.matches("button") ? card : card.querySelector("button")) ?? card
		).click();

		const pane = () => {
			return document.querySelector("[data-shell-thread]") as HTMLElement;
		};

		const article = () => {
			return articleWithText(pane() ?? document.body, "Native apps keep");
		};

		await until(() => !!article()?.querySelector("[data-link-embed]"));

		await userEvent.click(
			buttonIn(article() as HTMLElement, "Remove link preview") as HTMLElement,
		);

		await until(() => !!document.querySelector("[data-link-previews]"));

		const dialog = dialogWith("Link previews") as HTMLElement;
		const save = buttonIn(dialog, "Save") as HTMLButtonElement;

		await until(() => !save.disabled);
		await userEvent.click(save);

		await until(
			() => !!article() && !article()?.querySelector("[data-link-embed]"),
		);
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
});

describe("message rendering", () => {
	it("highlights role mentions, crowns the owner and renders Bluesky posts", async () => {
		await mount(`/app/c/${TRAIL}/${TEXT}/planning`);
		await findArticle("Route options");

		const mention = await findArticle("Route options");

		expect(
			mention
				.querySelector("[data-highlight]")
				?.getAttribute("data-highlight") ??
				mention.getAttribute("data-highlight"),
		).toBe("mention");

		expect(mention.querySelector("[data-owner-badge]")).not.toBeNull();

		const plain = await findArticle("In! I can drive");

		expect(plain.querySelector("[data-owner-badge]")).toBeNull();

		const post = await findArticle("Latest from the guides");

		await until(() => !!post.querySelector("[data-bluesky-embed]"));

		expect(post.querySelector("[data-bluesky-embed]")?.textContent).toContain(
			"Tre Cime loop is open again",
		);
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

	it("keeps reply where the viewer can post", async () => {
		await mount(DEV_PATH);

		const article = await findArticle("Signals docs");

		await openMenu(article, "Reply");
		expect(menuItem("Reply")).toBeTruthy();
		await closeMenu();
	});
});
