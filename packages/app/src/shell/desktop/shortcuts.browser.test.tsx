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

	it.each([
		true,
		false,
	])("matches exact navigation modifiers and platform defaults (mac %s)", (mac) => {
		const handler = createShortcuts(mac);
		const mod = { metaKey: mac, ctrlKey: !mac };
		const alt = { altKey: true };
		const unread = { ...alt, shiftKey: true };

		const actions = {
			"channel.previous": vi.fn(),
			"channel.next": vi.fn(),
			"space.previous": vi.fn(),
			"space.next": vi.fn(),
			"channel.previousUnread": vi.fn(),
			"channel.nextUnread": vi.fn(),
			"channel.previousMention": vi.fn(),
			"channel.nextMention": vi.fn(),
			"settings.open": vi.fn(),
			"message.reply": vi.fn(),
			"message.forward": vi.fn(),
			"composer.focusHistory": vi.fn(),
		};

		const check = (id: keyof typeof actions, event: KeyboardEvent) => {
			expect(handler.dispatch(event, actions)).toBe(true);
			expect(event.defaultPrevented).toBe(true);
			expect(actions[id]).toHaveBeenCalledTimes(1);
		};

		check("channel.previous", press("ArrowUp", alt));
		check("channel.next", press("ArrowDown", alt));
		check("space.previous", press("ArrowUp", { ...alt, ctrlKey: true }));
		check("space.next", press("ArrowDown", { ...alt, ctrlKey: true }));
		check("channel.previousUnread", press("ArrowUp", unread));
		check("channel.nextUnread", press("ArrowDown", unread));
		check("channel.previousMention", press("ArrowUp", { ...unread, ...mod }));
		check("channel.nextMention", press("ArrowDown", { ...unread, ...mod }));
		check("settings.open", press(",", mod));
		check("message.reply", press("R"));
		check("message.forward", press("f"));
		check("composer.focusHistory", press("Escape"));

		expect(
			handler.dispatch(press(",", { ctrlKey: mac, metaKey: !mac }), actions),
		).toBe(false);
	});

	it("restores only overrides and supports disabling, individual reset and full reset", () => {
		const handler = createShortcuts(false);
		const reply = vi.fn();
		const bindings = [{ key: "x" }, { code: "KeyQ" }];

		handler.set("message.reply", bindings);
		handler.set("message.forward", []);

		expect(JSON.parse(localStorage.getItem(storageKey) ?? "null")).toEqual({
			"message.reply": bindings,
			"message.forward": [],
		});

		for (const shortcuts of [handler, createShortcuts(false)]) {
			const actions = { "message.reply": reply, "message.forward": reply };

			expect(shortcuts.dispatch(press("r"), actions)).toBe(false);
			expect(shortcuts.dispatch(press("f"), actions)).toBe(false);
			expect(shortcuts.dispatch(press("x"), actions)).toBe(true);

			expect(shortcuts.dispatch(press("й", { code: "KeyQ" }), actions)).toBe(
				true,
			);
		}

		expect(reply).toHaveBeenCalledTimes(4);
		handler.reset("message.reply");

		expect(createShortcuts(false).bindingsFor("message.reply")).toEqual([
			{ key: "r" },
		]);

		expect(createShortcuts(false).bindingsFor("message.forward")).toEqual([]);
		handler.reset();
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

	it("keeps an unbound action disabled across restarts until reset", () => {
		const handler = createShortcuts(false);

		handler.set("message.forward", []);

		const restored = createShortcuts(false);
		const actions = { "message.forward": vi.fn() };

		expect(restored.dispatch(press("f"), actions)).toBe(false);
		restored.reset("message.forward");
		expect(createShortcuts(false).dispatch(press("f"), actions)).toBe(true);
		expect(actions["message.forward"]).toHaveBeenCalledTimes(1);
	});

	it("ignores corrupt entries independently and rejects invalid runtime changes", () => {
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
			expect(handler.set("message.forward", [{ key: "" }])).toBe(false);
			expect(handler.bindingsFor("message.forward")).toEqual([]);
		}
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
