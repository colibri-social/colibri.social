import { expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	DEV_PATH,
	main,
	mount,
	rightClick,
	send,
	springCard,
	until,
	wait,
} from "./desktop-test-kit";

const header = () => {
	return document.querySelector("[data-outlet='header']") as HTMLElement;
};

const membersToggle = () => {
	return header().querySelector("button[aria-pressed][aria-label$='members']");
};

const viewLabel = (name: string) => {
	return Array.from(header().querySelectorAll("label")).find((label) =>
		label.textContent?.startsWith(name),
	) as HTMLElement;
};

const checkedView = () => {
	return header().querySelector<HTMLInputElement>(
		"[data-segmented-control] input:checked",
	)?.value;
};

const cardButton = (card: HTMLElement) => {
	return (card.matches("button") ? card : card.querySelector("button")) ?? card;
};

const shiftClick = (element: HTMLElement) => {
	return element.dispatchEvent(
		new MouseEvent("click", {
			bubbles: true,
			cancelable: true,
			shiftKey: true,
		}),
	);
};

const pressLeft = (element: Element) => {
	const box = element.getBoundingClientRect();

	const init = {
		bubbles: true,
		cancelable: true,
		button: 0,
		clientX: box.left + Math.min(40, box.width / 2),
		clientY: box.top + Math.min(8, box.height / 2),
	};

	element.dispatchEvent(
		new PointerEvent("pointerdown", { ...init, pointerType: "mouse" }),
	);

	element.dispatchEvent(new MouseEvent("mousedown", init));

	element.dispatchEvent(
		new PointerEvent("pointerup", { ...init, pointerType: "mouse" }),
	);

	element.dispatchEvent(new MouseEvent("mouseup", init));
	element.dispatchEvent(new MouseEvent("click", init));
};

const openOverlay = async () => {
	await userEvent.click(
		Array.from(header().querySelectorAll("label")).find((label) =>
			label.textContent?.startsWith("Threads"),
		) as HTMLElement,
	);

	const row = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>(
				"[data-threads-overlay] [data-thread-list] button",
			),
		).find((button) => button.textContent?.includes("Spring tuning"));
	};

	await until(() => !!row());

	return row() as HTMLElement;
};

it("opens a thread card in the split pane, and in the full view with Shift", async () => {
	await mount();

	const chatList = main().querySelector("[data-message-list]");

	(cardButton(await springCard()) as HTMLElement).click();

	await until(
		() =>
			document
				.querySelector("[data-shell-thread] [data-thread-view]")
				?.getAttribute("data-presentation") === "split",
	);

	expect(membersToggle()).toBeNull();

	const pane = document.querySelector("[data-shell-thread]") as HTMLElement;

	await userEvent.click(
		pane.querySelector("button[aria-label='Close thread']") as HTMLElement,
	);

	await until(() => !document.querySelector("[data-shell-thread]"));
	shiftClick(cardButton(await springCard()) as HTMLElement);
	await until(() => !!document.querySelector("[data-thread-full]"));
	expect(location.pathname).toMatch(/\/t\/[^/]+\/full$/);
	await until(() => header().querySelector("h1")?.textContent === "dev");
	expect(document.querySelector("[data-shell-thread]")).toBeNull();
	expect(header().querySelectorAll("[data-channel-header]")).toHaveLength(1);

	expect(
		header().querySelector("[data-channel-description]")?.textContent,
	).toBe("Spring tuning");

	expect(
		header().querySelector("button[aria-label='Close thread']"),
	).toBeNull();

	expect(header().querySelector("button[aria-label^='Back to']")).toBeNull();
	expect(checkedView()).toBe("threads");
	expect(membersToggle()).not.toBeNull();

	expect(
		header().querySelector("button[aria-label$='thread'][aria-pressed]"),
	).not.toBeNull();

	await userEvent.click(viewLabel("Chat"));
	await until(() => !document.querySelector("[data-thread-full]"));
	expect(location.pathname).toBe(DEV_PATH);
	expect(header().querySelector("h1")?.textContent).toBe("dev");
	expect(main().querySelector("[data-message-list]")).toBe(chatList);
});

it("opens threads from the overlay in the full view, and in the pane with Shift", async () => {
	await mount();
	await userEvent.click(await openOverlay());
	await until(() => !!document.querySelector("[data-thread-full]"));
	expect(document.querySelector("[data-threads-overlay]")).toBeNull();
	await userEvent.keyboard("{Escape}");
	await wait(300);
	expect(document.querySelector("[data-thread-full]")).not.toBeNull();
	await userEvent.click(viewLabel("Chat"));
	await until(() => !document.querySelector("[data-thread-full]"));
	expect(location.pathname).toBe(DEV_PATH);
	shiftClick(await openOverlay());

	await until(
		() =>
			document
				.querySelector("[data-shell-thread] [data-thread-view]")
				?.getAttribute("data-presentation") === "split",
	);

	expect(document.querySelector("[data-thread-full]")).toBeNull();
});

it("expands the split pane into the full view", async () => {
	await mount();
	(cardButton(await springCard()) as HTMLElement).click();
	await until(() => !!document.querySelector("[data-shell-thread]"));

	await userEvent.click(
		document.querySelector(
			"[data-shell-thread] button[aria-label='Expand thread']",
		) as HTMLElement,
	);

	await until(() => !!document.querySelector("[data-thread-full]"));
	expect(document.querySelector("[data-shell-thread]")).toBeNull();
	expect(location.pathname).toMatch(/\/full$/);
});

it("opens the thread list from the full view and returns to chat from there", async () => {
	await mount();
	await userEvent.click(await openOverlay());
	await until(() => !!document.querySelector("[data-thread-full]"));
	await until(() => checkedView() === "threads");
	await userEvent.click(viewLabel("Threads"));
	await until(() => !!document.querySelector("[data-threads-overlay]"));
	expect(document.querySelector("[data-thread-full]")).not.toBeNull();
	await userEvent.click(viewLabel("Chat"));

	await until(
		() =>
			!document.querySelector("[data-threads-overlay]") &&
			!document.querySelector("[data-thread-full]"),
	);

	expect(location.pathname).toBe(DEV_PATH);
	expect(checkedView()).toBe("chat");
});

it("mutes the thread from the full view and leaves the channel unmuted", async () => {
	await mount();
	await userEvent.click(await openOverlay());
	await until(() => !!document.querySelector("[data-thread-full]"));

	const muteButton = (label: string) => {
		return header().querySelector<HTMLElement>(`button[aria-label='${label}']`);
	};

	await until(() => !!muteButton("Mute thread"));
	await userEvent.click(muteButton("Mute thread") as HTMLElement);
	await until(() => !!muteButton("Unmute thread"));
	await userEvent.click(viewLabel("Chat"));
	await until(() => !document.querySelector("[data-thread-full]"));
	await until(() => !!muteButton("Mute channel"));
	expect(muteButton("Unmute channel")).toBeNull();
});

it("leaves and follows a thread from its context menu", async () => {
	await mount();

	const item = (label: string) => {
		return Array.from(
			document.querySelectorAll<HTMLElement>("[role='menuitem']"),
		).find((entry) => entry.textContent?.includes(label));
	};

	const menuClosed = () => {
		return until(() => !document.querySelector("[role='menuitem']"));
	};

	rightClick(cardButton(await springCard()) as HTMLElement);
	await until(() => !!item("Leave thread"));
	expect(item("Follow thread")).toBeUndefined();
	await userEvent.click(item("Leave thread") as HTMLElement);
	await menuClosed();
	rightClick(cardButton(await springCard()) as HTMLElement);
	await until(() => !!item("Follow thread"));
	expect(item("Leave thread")).toBeUndefined();
	await userEvent.click(item("Follow thread") as HTMLElement);
	await menuClosed();
	rightClick(cardButton(await springCard()) as HTMLElement);
	await until(() => !!item("Leave thread"));
	expect(item("Follow thread")).toBeUndefined();
});

it("opens a thread created from a draft in the split pane", async () => {
	await mount();

	const article = await send("Draft starter");

	rightClick(article);

	const item = () => {
		return Array.from(
			document.querySelectorAll<HTMLElement>("[role='menuitem']"),
		).find((entry) => entry.textContent?.includes("Open thread"));
	};

	await until(() => !!item());
	await userEvent.click(item() as HTMLElement);

	await until(
		() =>
			!!document.querySelector("[data-shell-thread] [data-thread-draft-view]"),
	);

	const editor = document.querySelector<HTMLElement>(
		"[data-shell-thread] [contenteditable='true']",
	) as HTMLElement;

	await userEvent.click(editor);
	await userEvent.keyboard("First words{Enter}");

	await until(
		() =>
			document
				.querySelector("[data-shell-thread] [data-thread-view]")
				?.getAttribute("data-presentation") === "split",
		10000,
	);

	expect(document.querySelector("[data-thread-full]")).toBeNull();
});

it("closes a message menu on a press on the same message without acting on it", async () => {
	await mount();

	const article = await send("Menu target");

	rightClick(article);
	await until(() => !!document.querySelector("[role='menu']"));
	pressLeft(article.querySelector("[data-message-content]") ?? article);
	await until(() => !document.querySelector("[role='menu']"));
	await wait(200);
	expect(document.querySelector("[role='menu']")).toBeNull();
	rightClick(await springCard());

	await until(
		() =>
			document.querySelector("[role='menu']")?.getAttribute("aria-label") ===
			"Spring tuning options",
	);

	pressLeft(cardButton(await springCard()) as HTMLElement);
	await until(() => !document.querySelector("[role='menu']"));
	await wait(300);
	expect(document.querySelector("[data-shell-thread]")).toBeNull();
	expect(document.querySelector("[data-thread-full]")).toBeNull();
});

it("hides a message toolbar while the threads overlay covers its message", async () => {
	await mount();

	const article = await send("Toolbar under the overlay");

	const layer = () => {
		return article.querySelector<HTMLElement>("[data-message-toolbar]");
	};

	window.dispatchEvent(
		new PointerEvent("pointermove", { clientX: 1, clientY: 1 }),
	);

	article.dispatchEvent(new PointerEvent("pointerenter"));
	await until(() => !!layer()?.matches(":popover-open"));
	expect(layer()?.hasAttribute("data-overlay-hidden")).toBe(false);
	viewLabel("Threads").click();
	await until(() => !!document.querySelector("[data-threads-overlay]"));
	await until(() => !!layer()?.hasAttribute("data-overlay-hidden"));
	expect(layer()?.matches(":popover-open")).toBe(true);
	expect(getComputedStyle(layer() as HTMLElement).opacity).toBe("0");
	expect(getComputedStyle(layer() as HTMLElement).pointerEvents).toBe("none");
	viewLabel("Chat").click();
	await until(() => !document.querySelector("[data-threads-overlay]"));
	await until(() => !layer()?.hasAttribute("data-overlay-hidden"));
});

it("shows the thread's latest message on its card in the chat", async () => {
	await mount();

	const card = await springCard();

	expect(
		card.querySelector("[data-thread-last] [data-thread-last-text]")
			?.textContent,
	).toBe("Fair. Keeping it fixed.");
});

it("sends typing to the composer of the pane that holds focus", async () => {
	await mount();
	(cardButton(await springCard()) as HTMLElement).click();

	const editorIn = (pane: string) => {
		return document.querySelector<HTMLElement>(
			`${pane} [data-composer] [contenteditable='true']`,
		);
	};

	await until(() => !!editorIn("[data-shell-thread]"));
	await wait(1000);

	const view = document.querySelector(
		"[data-shell-thread] [data-thread-view]",
	) as HTMLElement;

	view.tabIndex = -1;
	view.focus();
	await userEvent.keyboard("t");

	await until(() => editorIn("[data-shell-thread]")?.textContent === "t");
	expect(editorIn("[data-shell-main]")?.textContent).toBe("");

	(document.activeElement as HTMLElement | null)?.blur();
	await userEvent.keyboard("m");

	await until(() => editorIn("[data-shell-main]")?.textContent === "m");
	expect(editorIn("[data-shell-thread]")?.textContent).toBe("t");
});

it("keeps viewing the channel while a split thread opens and closes", async () => {
	const { store } = await mount();

	await until(() => !!store.viewing());

	const channel = store.viewing();

	if (!channel) throw new Error("The channel should be on screen");

	(cardButton(await springCard()) as HTMLElement).click();
	await until(() => store.visibleChannels().length === 2);
	expect(store.isViewing(channel)).toBe(true);

	await userEvent.click(
		document.querySelector(
			"[data-shell-thread] button[aria-label='Close thread']",
		) as HTMLElement,
	);

	await until(() => store.visibleChannels().length === 1);
	expect(store.viewing()).toBe(channel);

	shiftClick(cardButton(await springCard()) as HTMLElement);
	await until(() => !!document.querySelector("[data-thread-full]"));
	await until(() => !store.isViewing(channel));
});
