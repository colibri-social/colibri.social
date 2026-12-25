import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { main, mainEditor, mount, send, until } from "./desktop-test-kit";

afterEach(() => localStorage.removeItem(DEVICE_KEYS.shortcutOverrides));

const replying = () => {
	return !!main().querySelector('[data-composer-bar="reply"][data-open]');
};

it("returns to the composer with Enter without submitting the draft", async () => {
	await mount();

	await userEvent.click(mainEditor());
	await userEvent.keyboard("Draft{Escape}");
	await until(() => !!document.activeElement?.matches("[data-message]"));
	await userEvent.keyboard("{Enter}");
	await until(() => document.activeElement === mainEditor());
	expect(mainEditor().textContent).toBe("Draft");

	const held = new KeyboardEvent("keydown", {
		key: "Enter",
		repeat: true,
		bubbles: true,
		cancelable: true,
	});

	mainEditor().dispatchEvent(held);
	expect(held.defaultPrevented).toBe(true);
	mainEditor().blur();
	await userEvent.keyboard("{Enter}");
	await until(() => document.activeElement === mainEditor());
	expect(mainEditor().textContent).toBe("Draft");
});

it.each([
	"click",
	"keyboard",
])("resumes history immediately when Escape closes an image opened by %s", async (method) => {
	await mount();

	const imageButton = () => {
		return main().querySelector<HTMLButtonElement>(
			'[data-media-kind="image"] button',
		);
	};

	await until(() => !!imageButton());

	const image = imageButton();

	if (!image) throw new Error("Missing image");

	const row = image.closest("[data-message-key]");

	if (method === "click") {
		await userEvent.click(image);
	} else {
		image.focus();
		await userEvent.keyboard("{Enter}");
	}

	await until(
		() => !!document.querySelector('[data-lightbox][data-phase="open"]'),
	);

	await userEvent.keyboard("{Escape}");
	expect(document.activeElement).toBe(row);

	if (method === "click") {
		mainEditor().focus();
		await userEvent.keyboard("{Escape}");
		expect(document.activeElement).toBe(row);
	}

	await userEvent.keyboard("{ArrowUp}");

	const previous = document.activeElement;

	expect(previous).not.toBe(row);
	expect(previous?.matches("[data-message-key]")).toBe(true);
	await until(() => !document.querySelector("[data-lightbox]"));
	expect(document.activeElement).toBe(previous);
});

it("leaves the composer even when no message is visible", async () => {
	await mount();
	await userEvent.click(mainEditor());

	const feed = main().querySelector<HTMLElement>("[data-message-feed]");

	if (!feed) throw new Error("Missing feed");

	// Keep the feed focusable while hiding even rows mounted after this point.
	feed.style.transform = "scaleY(0)";

	await userEvent.keyboard("{Escape}");
	expect(document.activeElement).toBe(feed);
	await userEvent.keyboard("{Enter}");
	await until(() => document.activeElement === mainEditor());
});

it("moves from the composer into history, replies and returns without losing a draft", async () => {
	await mount();

	const first = await send("First keyboard target");
	const last = await send("Last keyboard target");
	const lastKey = last.dataset.messageKey;

	await userEvent.keyboard("My draft{Escape}");
	await until(() => document.activeElement === last);

	await userEvent.keyboard("{ArrowUp}");
	expect(document.activeElement).toBe(first);
	await userEvent.keyboard("r");
	await until(() => replying() && document.activeElement === mainEditor());
	expect(mainEditor().textContent).toBe("My draft");
	await userEvent.keyboard("{Escape}");
	await until(() => !replying());
	expect(document.activeElement).toBe(mainEditor());
	await userEvent.keyboard("{Escape}");
	await until(() => document.activeElement === first);
	await userEvent.keyboard("{Home}");

	await until(
		() => document.activeElement?.getAttribute("aria-posinset") === "1",
	);

	await userEvent.keyboard("{PageDown}");

	await until(
		() => Number(document.activeElement?.getAttribute("aria-posinset")) > 1,
	);

	await userEvent.keyboard("{PageUp}");

	await until(
		() => document.activeElement?.getAttribute("aria-posinset") === "1",
	);

	await userEvent.keyboard("{End}");

	// Virtualization can recreate the row after it leaves the viewport.
	await until(
		() => document.activeElement?.getAttribute("data-message-key") === lastKey,
	);

	const scroller = main().querySelector("[data-message-list-scroller]");

	if (!scroller) throw new Error("Missing history");

	await until(
		() =>
			scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop <= 1,
	);

	await userEvent.keyboard("f");
	await until(() => !!document.querySelector("[data-forward-modal]"));
	expect(mainEditor().textContent).toBe("My draft");
});

it("navigates Forward destinations and extends selection without sending", async () => {
	await mount();
	await send("Forward by keyboard");
	await userEvent.keyboard("{Escape}f");

	await until(
		() =>
			!!document.activeElement?.matches(
				"[data-forward-modal] input[type=search]",
			),
	);

	const search = document.activeElement;

	const checked = () => {
		return document.querySelectorAll("[data-forward-modal] input:checked")
			.length;
	};

	await userEvent.keyboard("{ArrowDown}");

	const first = document.activeElement;

	expect(first?.matches("input[type=checkbox]:enabled")).toBe(true);
	await userEvent.keyboard("{ArrowUp}");
	expect(document.activeElement).toBe(search);
	await userEvent.keyboard("{ArrowDown} {Shift>}{ArrowDown}{/Shift}");
	expect(checked()).toBe(2);
	await userEvent.keyboard("{ArrowUp}");
	expect(document.activeElement).toBe(first);
	await userEvent.keyboard(" ");
	expect(checked()).toBe(1);
	await userEvent.keyboard("{ArrowRight}");

	expect(
		first?.closest("[data-destination-channel]")?.hasAttribute("data-expanded"),
	).toBe(true);

	await userEvent.keyboard("{ArrowLeft}");

	expect(
		first?.closest("[data-destination-channel]")?.hasAttribute("data-expanded"),
	).toBe(false);

	await userEvent.keyboard("{Enter}");

	expect(document.activeElement).toBe(
		document.querySelector("[data-forward-submit]")?.closest("button"),
	);

	await userEvent.keyboard("{Escape}");
	await until(() => !!document.activeElement?.matches("[data-message]"));
});

it("selects messages by keyboard and cancels the picker before clearing selection", async () => {
	await mount();

	const first = await send("First");
	const target = await send("Middle");
	const last = await send("Last");

	await userEvent.keyboard("{Escape}{ArrowUp}");
	await until(() => document.activeElement === target);
	await userEvent.keyboard("m");

	const bar = () => {
		return main().querySelector("[data-message-selection-bar]");
	};

	const selected = () => {
		return [first, target, last].filter((row) =>
			row.closest("[data-message-select]")?.hasAttribute("data-selected"),
		);
	};

	await until(() => !!bar());
	expect(selected()).toEqual([target]);
	await userEvent.keyboard("{ArrowDown}");
	expect(document.activeElement).toBe(last);
	expect(selected()).toEqual([target]);
	await userEvent.keyboard(" ");
	expect(selected()).toEqual([target, last]);
	await userEvent.keyboard("{Shift>}{ArrowUp}{ArrowUp}{/Shift}");
	expect(document.activeElement).toBe(first);
	expect(selected()).toEqual([first, target, last]);
	await userEvent.keyboard("{ArrowDown} {ArrowUp}");
	expect(selected()).toEqual([first, last]);
	await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}");
	expect(selected()).toEqual([first, target, last]);
	await userEvent.keyboard(" ");
	expect(selected()).toEqual([first, last]);
	await userEvent.keyboard("{Enter}");

	await until(
		() => !!document.activeElement?.matches("[data-move-picker] input"),
	);

	expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
		"Move 2 messages",
	);

	await userEvent.keyboard("spring");

	await until(
		() =>
			!!document.querySelector("[data-move-picker] [data-destination-thread]"),
	);

	await userEvent.keyboard("{ArrowUp}");
	expect(document.activeElement?.textContent).toContain("Spring tuning");
	await userEvent.keyboard("{ArrowLeft}");
	expect(document.activeElement?.textContent).toContain("dev");
	await userEvent.keyboard("{ArrowDown}");
	expect(document.activeElement?.textContent).toContain("Spring tuning");
	await userEvent.keyboard("{Escape}");
	await until(() => !document.querySelector("[data-move-picker]"));
	expect(selected()).toEqual([first, last]);
	await until(() => document.activeElement === target);
	await userEvent.keyboard("{Escape}");
	await until(() => !bar());
});

it("honors remapped history and reply bindings and disabled forwarding", async () => {
	localStorage.setItem(
		DEVICE_KEYS.shortcutOverrides,
		JSON.stringify({
			"composer.focusHistory": [{ key: "F2" }],
			"composer.focus": [{ key: "F3" }],
			"message.reply": [{ key: "x" }],
			"message.forward": [],
		}),
	);

	await mount();

	const target = await send("Remapped keyboard target");

	await userEvent.keyboard("{Escape}");
	expect(document.activeElement).toBe(mainEditor());
	await userEvent.keyboard("{F2}");
	await until(() => document.activeElement === target);
	await userEvent.keyboard("{Enter}");
	expect(document.activeElement).toBe(target);
	await userEvent.keyboard("{F3}");
	await until(() => document.activeElement === mainEditor());
	await userEvent.keyboard("{F2}f");
	await until(() => mainEditor().textContent === "f");
	expect(document.querySelector("[data-forward-modal]")).toBeNull();
	await userEvent.keyboard("{F2}x");
	await until(replying);
	expect(mainEditor().textContent).toBe("f");
});
