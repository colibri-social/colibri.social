import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEVICE_KEYS } from "../../data/device-prefs";
import { createShortcuts } from "./shortcuts";

const storageKey = DEVICE_KEYS.shortcutOverrides;

const press = (key: string, options: KeyboardEventInit = {}) => {
	return new KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
		...options,
	});
};

describe("desktop shortcuts", () => {
	beforeEach(() => localStorage.removeItem(storageKey));

	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.removeItem(storageKey);
	});

	const checkDefault = (mac: boolean) => {
		const handler = createShortcuts(mac);

		return (
			action: Parameters<typeof handler.bindingsFor>[0],
			event: KeyboardEvent,
		) => {
			const run = vi.fn();

			expect(handler.dispatch(event, { [action]: run })).toBe(true);
			expect(event.defaultPrevented).toBe(true);
			expect(run).toHaveBeenCalledTimes(1);
		};
	};

	it("claims the shared desktop shortcuts", () => {
		const check = checkDefault(false);
		const alt = { altKey: true };
		const unread = { ...alt, shiftKey: true };

		check("channel.previous", press("ArrowUp", alt));
		check("channel.next", press("ArrowDown", alt));
		check("channel.previousUnread", press("ArrowUp", unread));
		check("channel.nextUnread", press("ArrowDown", unread));
		check("message.reply", press("R"));
		check("message.forward", press("f"));
		check("message.move", press("m"));
		check("composer.focus", press("Enter"));
		check("composer.focusHistory", press("Escape"));
	});

	it.each([
		true,
		false,
	])("uses Ctrl for Spaces and the platform modifier for mentions and Settings (mac %s)", (mac) => {
		const check = checkDefault(mac);
		const mod = { metaKey: mac, ctrlKey: !mac };
		const space = { altKey: true, ctrlKey: true };
		const mention = { altKey: true, shiftKey: true, ...mod };

		check("space.previous", press("ArrowUp", space));
		check("space.next", press("ArrowDown", space));
		check("channel.previousMention", press("ArrowUp", mention));
		check("channel.nextMention", press("ArrowDown", mention));
		check("settings.open", press(",", mod));
		check("shortcuts.open", press("/", mod));

		const other = press(",", { ctrlKey: mac, metaKey: !mac });

		expect(
			createShortcuts(mac).dispatch(other, { "settings.open": vi.fn() }),
		).toBe(false);
	});

	it("persists only overrides, including disabled actions, until reset", () => {
		const handler = createShortcuts(false);
		const bindings = [{ key: "x" }, { code: "KeyQ" }];
		const actions = { "message.reply": vi.fn(), "message.forward": vi.fn() };

		handler.set("message.reply", bindings);
		handler.set("message.forward", []);
		expect(handler.dispatch(press("r"), actions)).toBe(false);
		expect(handler.dispatch(press("x"), actions)).toBe(true);

		expect(JSON.parse(localStorage.getItem(storageKey) ?? "null")).toEqual({
			"message.reply": bindings,
			"message.forward": [],
		});

		const restored = createShortcuts(false);

		expect(restored.dispatch(press("й", { code: "KeyQ" }), actions)).toBe(true);
		expect(restored.dispatch(press("f"), actions)).toBe(false);
		restored.reset("message.forward");

		const reset = createShortcuts(false);

		expect(reset.dispatch(press("f"), actions)).toBe(true);
		expect(reset.bindingsFor("message.reply")).toEqual(bindings);
		reset.reset();
		expect(localStorage.getItem(storageKey)).toBeNull();
	});

	it("follows the character or the physical position across keyboard layouts", () => {
		const handler = createShortcuts(false);
		const actions = { "message.reply": vi.fn() };
		const qPosition = press("a", { code: "KeyQ" });
		const aPosition = press("q", { code: "KeyA" });

		handler.set("message.reply", [{ key: "q" }]);
		expect(handler.dispatch(qPosition, actions)).toBe(false);
		expect(handler.dispatch(aPosition, actions)).toBe(true);
		handler.set("message.reply", [{ code: "KeyQ" }]);
		expect(handler.dispatch(press("q", { code: "KeyA" }), actions)).toBe(false);
		expect(handler.dispatch(qPosition, actions)).toBe(true);
	});

	it("ignores corrupt entries independently", () => {
		localStorage.setItem(storageKey, "{");

		expect(createShortcuts(false).bindingsFor("message.reply")).toEqual([
			{ key: "r" },
		]);

		for (const bad of [
			null,
			[{}],
			[{ key: "x", ctl: true }],
			[{ key: "x", code: "KeyX" }],
			[{ code: "" }],
		]) {
			localStorage.setItem(
				storageKey,
				JSON.stringify({ "message.reply": bad, "message.forward": [] }),
			);

			const handler = createShortcuts(false);

			expect(handler.bindingsFor("message.reply")).toEqual([{ key: "r" }]);
			expect(handler.bindingsFor("message.forward")).toEqual([]);
		}
	});

	it("rejects invalid changes without replacing the current binding", () => {
		const handler = createShortcuts(false);

		handler.set("message.forward", []);
		expect(handler.set("message.forward", [{ key: "" }])).toBe(false);
		expect(handler.bindingsFor("message.forward")).toEqual([]);
	});

	it("keeps in-memory changes when storage is blocked", () => {
		vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
			throw new Error("blocked");
		});

		vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
			throw new Error("blocked");
		});

		const handler = createShortcuts(false);

		handler.set("message.reply", [{ key: "x" }]);
		expect(handler.bindingsFor("message.reply")).toEqual([{ key: "x" }]);
	});

	it("leaves unavailable, consumed, composing and AltGraph events alone", () => {
		const handler = createShortcuts(false);
		const run = vi.fn();
		const consumed = press("r");

		consumed.preventDefault();
		expect(handler.dispatch(press("r"), {})).toBe(false);

		for (const event of [
			consumed,
			press("r", { isComposing: true }),
			press("r", { modifierAltGraph: true }),
			press("r", { shiftKey: true }),
		]) {
			expect(handler.dispatch(event, { "message.reply": run })).toBe(false);
		}

		expect(run).not.toHaveBeenCalled();
	});

	it("resolves collisions locally and respects the winning action’s repeat policy", () => {
		const handler = createShortcuts(false);
		const reply = vi.fn();
		const next = vi.fn();

		handler.set("channel.next", [{ key: "r" }]);

		const actions = { "message.reply": reply, "channel.next": next };
		const event = press("r");

		handler.dispatch(event, actions);
		handler.dispatch(event, { "channel.next": next });
		handler.dispatch(press("r", { repeat: true }), actions);
		expect(reply).toHaveBeenCalledTimes(1);
		expect(next).not.toHaveBeenCalled();
		handler.dispatch(press("r", { repeat: true }), { "channel.next": next });
		expect(next).toHaveBeenCalledTimes(1);
	});
});
