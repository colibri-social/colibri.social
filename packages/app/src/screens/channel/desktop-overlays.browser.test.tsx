import { toast } from "@colibri-social/ui";
import { expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	articleWithText,
	cleanupMounted,
	DEV_PATH,
	HQ,
	main,
	menuItem,
	mount,
	rightClick,
	send,
	springCard,
	until,
	wait,
} from "./desktop-test-kit";

const dialogNamed = (name: string) => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[role='dialog']"),
	).find(
		(dialog) =>
			dialog.getAttribute("aria-label") === name ||
			dialog.querySelector("h2")?.textContent === name ||
			document.getElementById(dialog.getAttribute("aria-labelledby") ?? "")
				?.textContent === name,
	);
};

const noMenu = () => {
	return until(() => !document.querySelector("[role='menu']"));
};

const fireDrag = (
	target: Element,
	type: "dragenter" | "dragover" | "dragleave" | "drop",
	dataTransfer: DataTransfer,
) => {
	const event = new DragEvent(type, {
		bubbles: true,
		cancelable: true,
		dataTransfer,
	});

	target.dispatchEvent(event);

	return event;
};

const files = () => {
	const transfer = new DataTransfer();

	transfer.items.add(
		new File(["notes"], "crow-notes.pdf", { type: "application/pdf" }),
	);

	return transfer;
};

const openThreadPane = async () => {
	const card = await springCard();

	(card.querySelector("button") ?? card).click();

	await until(
		() => !!document.querySelector("[data-shell-thread] [data-thread-view]"),
	);

	await wait(200);
};

it("forwards a message from a small modal", async () => {
	await mount();

	const article = await send("Forward this along");

	rightClick(article);
	await until(() => !!menuItem("Forward"));
	await userEvent.click(menuItem("Forward") as HTMLElement);
	await until(() => !!document.querySelector("[data-forward-modal]"));

	const dialog = dialogNamed("Forward message") as HTMLElement;

	expect(dialog).toBeTruthy();
	expect(dialog.getBoundingClientRect().width).toBeLessThanOrEqual(442);

	const search = dialog.querySelector<HTMLInputElement>(
		"input[aria-label='Search channels and threads']",
	) as HTMLInputElement;

	await userEvent.type(search, "general");

	const label = () => {
		return Array.from(
			dialog.querySelectorAll<HTMLElement>("[data-forward-channel]"),
		).find((element) => element.textContent === "general");
	};

	await until(() => !!label());
	await userEvent.click(label() as HTMLElement);

	const forward = Array.from(dialog.querySelectorAll("button")).find(
		(button) => button.textContent?.trim() === "Send",
	) as HTMLButtonElement;

	await until(() => !forward.disabled);
	await userEvent.click(forward);
	await until(() => !document.querySelector("[data-forward-modal]"));
	expect(document.querySelector("[data-corvu-drawer-content]")).toBeNull();
});

it("moves selected messages through the small destination modal with search", async () => {
	await mount();

	const article = await send("Move me somewhere");

	rightClick(article);
	await until(() => !!menuItem("Move messages"));
	await userEvent.click(menuItem("Move messages") as HTMLElement);
	await until(() => !!main().querySelector("[data-message-selection-bar]"));
	await noMenu();

	const move = Array.from(
		main().querySelectorAll<HTMLButtonElement>(
			"[data-message-selection-bar] button",
		),
	).find((button) => button.textContent?.includes("Move")) as HTMLButtonElement;

	await userEvent.click(move);
	await until(() => !!document.querySelector("[data-move-picker]"));

	const picker = document
		.querySelector("[data-move-picker]")
		?.closest("[role='dialog']") as HTMLElement;

	expect(picker.getBoundingClientRect().width).toBeLessThanOrEqual(442);

	const rows = () => {
		return Array.from(picker.querySelectorAll<HTMLElement>("button")).map(
			(button) => button.textContent?.trim() ?? "",
		);
	};

	await until(() => rows().some((text) => text.includes("Spring tuning")));
	expect(rows().some((text) => text.includes("New thread"))).toBe(true);

	await userEvent.type(
		picker.querySelector("input") as HTMLInputElement,
		"spring",
	);

	await until(() => !rows().some((text) => text === "general"));
	expect(rows().some((text) => text.includes("Spring tuning"))).toBe(true);

	const target = Array.from(
		picker.querySelectorAll<HTMLElement>("button"),
	).find((button) =>
		button.textContent?.includes("Spring tuning"),
	) as HTMLElement;

	await userEvent.click(target);
	await until(() => !document.querySelector("[data-move-picker]"));

	await until(
		() => !main().querySelector("[data-message-selection-bar]"),
		10000,
	);
});

it("opens the thread menu on right-click in chat and in the threads list", async () => {
	await mount();
	rightClick(await springCard());
	await until(() => !!menuItem("Rename thread"));

	const menus = document.querySelectorAll("[role='menu']");

	expect(menus).toHaveLength(1);
	expect(menus[0]?.getAttribute("aria-label")).toBe("Spring tuning options");
	await userEvent.click(menuItem("Rename thread") as HTMLElement);
	await until(() => !!document.querySelector("form[data-thread-rename]"));

	const form = document.querySelector(
		"form[data-thread-rename]",
	) as HTMLElement;

	expect(
		form.closest("[role='dialog']")?.getBoundingClientRect().width,
	).toBeLessThanOrEqual(442);

	const input = form.querySelector("input") as HTMLInputElement;

	await userEvent.clear(input);
	await userEvent.type(input, "Spring tuning notes");

	await userEvent.click(
		Array.from(form.querySelectorAll("button")).find(
			(button) => button.textContent?.trim() === "Rename",
		) as HTMLElement,
	);

	await until(() => !document.querySelector("form[data-thread-rename]"));
	await springCard("Spring tuning notes");
	await noMenu();

	const header = document.querySelector(
		"[data-outlet='header']",
	) as HTMLElement;

	await userEvent.click(
		Array.from(header.querySelectorAll("label")).find((label) =>
			label.textContent?.startsWith("Threads"),
		) as HTMLElement,
	);

	const row = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>(
				"[data-threads-overlay] [data-thread-list] button",
			),
		).find((button) => button.textContent?.includes("Spring tuning notes"));
	};

	await until(() => !!row());
	rightClick(row() as HTMLElement);
	await until(() => !!menuItem("Copy thread link"));

	expect(
		document.querySelector("[role='menu']")?.getAttribute("aria-label"),
	).toBe("Spring tuning notes options");

	expect(document.querySelector("[data-corvu-drawer-content]")).toBeNull();
}, 30000);

it("has no thread options button in the desktop thread pane header", async () => {
	await mount();
	await openThreadPane();

	const pane = document.querySelector("[data-shell-thread]") as HTMLElement;

	expect(pane.querySelector("button[aria-label='Thread options']")).toBeNull();

	expect(
		pane.querySelector("button[aria-label='Close thread']"),
	).not.toBeNull();
});

it("anchors custom emoji info and returns to the message after closing inline emoji", async () => {
	const { store } = await mount();

	const community = store.communities
		.value()
		?.find((entry) => entry.did === HQ);

	const dev = community
		? store.space(community).channelBySlug("dev")
		: undefined;

	if (!dev) throw new Error("dev missing");

	await store
		.channel(dev.space)
		.send(store.emoji.withFacets(HQ, "ship 🐦 :shipit:", []));

	const emoji = () => {
		return main().querySelector<HTMLElement>("[data-custom-emoji-button]");
	};

	await until(() => !!emoji());
	emoji()?.scrollIntoView({ block: "center" });
	await wait(200);
	await userEvent.click(emoji() as HTMLElement);
	await until(() => !!document.querySelector("[data-custom-emoji-drawer]"));

	const info = document.querySelector(
		"[data-custom-emoji-drawer]",
	) as HTMLElement;

	expect(info.dataset.platform).toBe("desktop");
	expect(document.querySelector("[data-corvu-drawer-content]")).toBeNull();

	const box = info.closest("[role='dialog']")?.getBoundingClientRect();
	const anchor = (emoji() as HTMLElement).getBoundingClientRect();

	expect(box).toBeTruthy();

	expect(
		Math.abs(
			(box?.left ?? 0) +
				(box?.width ?? 0) / 2 -
				(anchor.left + anchor.width / 2),
		),
	).toBeLessThan((box?.width ?? 0) / 2 + 1);

	expect(info.textContent).toContain(":shipit:");

	const row = emoji()?.closest("[data-message-key]");

	const resumeHistory = async (selector: string) => {
		await userEvent.keyboard("{Escape}");
		expect(document.activeElement).toBe(row);
		await userEvent.keyboard("{ArrowUp}");

		const previous = document.activeElement;

		expect(previous?.matches("[data-message-key]")).toBe(true);
		expect(previous).not.toBe(row);
		await until(() => !document.querySelector(selector));
		expect(document.activeElement).toBe(previous);
	};

	await resumeHistory("[data-custom-emoji-drawer]");

	const bird = row?.querySelector<HTMLElement>("[data-emoji-button]");

	if (!bird) throw new Error("Missing inline emoji");

	await userEvent.click(bird);
	await until(() => !!document.querySelector("[data-emoji-info]"));
	await resumeHistory("[data-emoji-info]");
});

it("drops files into the composer of the zone they land in", async () => {
	await mount();
	await openThreadPane();

	const chatZone = main().querySelector(
		"[data-attachment-dropzone]",
	) as HTMLElement;

	const paneZone = document.querySelector(
		"[data-shell-thread] [data-attachment-dropzone]",
	) as HTMLElement;

	expect(chatZone).not.toBeNull();
	expect(paneZone).not.toBeNull();

	const overlayOf = (zone: HTMLElement) => {
		return zone.querySelector(
			"[data-attachment-dropzone-overlay]",
		) as HTMLElement;
	};

	const chatArea =
		chatZone.querySelector("[data-message-list-scroller]") ?? chatZone;

	const transfer = files();

	fireDrag(chatArea, "dragenter", transfer);
	expect(overlayOf(chatZone).hasAttribute("data-visible")).toBe(true);
	expect(overlayOf(paneZone).hasAttribute("data-visible")).toBe(false);
	fireDrag(chatArea, "dragover", transfer);
	fireDrag(chatArea, "drop", transfer);

	const trayOf = (zone: HTMLElement) => {
		return zone.querySelector("[data-attachment-draft]");
	};

	await until(() => !!trayOf(chatZone));
	expect(trayOf(paneZone)).toBeNull();

	const paneArea =
		paneZone.querySelector("[data-message-list-scroller]") ?? paneZone;

	const second = files();

	fireDrag(paneArea, "dragenter", second);
	expect(overlayOf(paneZone).hasAttribute("data-visible")).toBe(true);
	expect(overlayOf(chatZone).hasAttribute("data-visible")).toBe(false);
	fireDrag(paneArea, "drop", second);
	await until(() => !!trayOf(paneZone));
	expect(location.pathname.startsWith(DEV_PATH)).toBe(true);
	expect(articleWithText(main(), "crow-notes.pdf")).toBeUndefined();
});

const overlaps = (a: DOMRect, b: DOMRect) => {
	return (
		a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
	);
};

const toastBoxes = () => {
	return Array.from(
		document.querySelectorAll<HTMLElement>("[data-toaster] li[data-toast]"),
	).map((item) => item.getBoundingClientRect());
};

const settledToasts = async () => {
	await until(() => toastBoxes().some((box) => box.height > 0));
	await wait(450);

	return toastBoxes();
};

const userPanel = () => {
	return document.querySelector<HTMLElement>(
		"[data-user-panel]",
	) as HTMLElement;
};

it("stacks toasts bottom-left above the user panel", async () => {
	await mount();
	toast("Something happened");
	toast("Something else happened");

	const boxes = await settledToasts();
	const panel = userPanel().getBoundingClientRect();

	const composer = (
		main().querySelector("[data-chat-footer]") as HTMLElement
	).getBoundingClientRect();

	const members = document
		.querySelector<HTMLElement>("[data-member-list]")
		?.getBoundingClientRect();

	const front = boxes.reduce((widest, box) =>
		box.width > widest.width ? box : widest,
	);

	expect(Math.abs(front.left - panel.left)).toBeLessThanOrEqual(1);

	for (const box of boxes) {
		expect(box.bottom).toBeLessThanOrEqual(panel.top);
		expect(overlaps(box, composer)).toBe(false);

		if (members) expect(overlaps(box, members)).toBe(false);
	}
});

it("stacks toasts above the open profile popover", async () => {
	await mount();

	const trigger = userPanel().querySelector<HTMLElement>("button");

	if (!trigger) throw new Error("missing profile trigger");

	await userEvent.click(trigger);
	await until(() => trigger.getAttribute("aria-expanded") === "true");
	await until(() => !!document.querySelector("[data-profile-popover]"));
	await wait(300);
	toast("Profile updated");

	const boxes = await settledToasts();

	const popover = (
		document.querySelector("[data-profile-popover]") as HTMLElement
	).getBoundingClientRect();

	for (const box of boxes) {
		expect(box.bottom).toBeLessThanOrEqual(popover.top);
		expect(overlaps(box, popover)).toBe(false);
	}
});

it("keeps toasts clear of the selection bar", async () => {
	await mount();

	const article = await send("Toast check");

	rightClick(article);
	await until(() => !!menuItem("Move messages"));
	await userEvent.click(menuItem("Move messages") as HTMLElement);
	await until(() => !!main().querySelector("[data-message-selection-bar]"));
	toast("Selection started");

	const boxes = await settledToasts();

	const bar = (
		main().querySelector("[data-message-selection-bar]") as HTMLElement
	).getBoundingClientRect();

	for (const box of boxes) expect(overlaps(box, bar)).toBe(false);
});

it("clears the toast anchor when the desktop shell unmounts", async () => {
	await mount();

	const root = document.documentElement.style;

	await until(() => root.getPropertyValue("--toast-left") !== "");
	cleanupMounted();
	expect(root.getPropertyValue("--toast-left")).toBe("");
	expect(root.getPropertyValue("--toast-bottom")).toBe("");
	expect(root.getPropertyValue("--toast-width")).toBe("");
});
