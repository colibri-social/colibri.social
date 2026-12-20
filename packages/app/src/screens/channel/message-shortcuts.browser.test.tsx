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

	await userEvent.keyboard("f");
	await until(() => !!document.querySelector("[data-forward-modal]"));
	expect(mainEditor().textContent).toBe("My draft");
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
