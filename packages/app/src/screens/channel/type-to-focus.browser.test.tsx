import { afterEach, describe, expect, it } from "vitest";
import { redirectsToComposer } from "./type-to-focus";

afterEach(() => {
	document.body.replaceChildren();
});

const press = (init: KeyboardEventInit, target: Element = document.body) => {
	const event = new KeyboardEvent("keydown", {
		bubbles: true,
		cancelable: true,
		...init,
	});

	let redirected = false;

	const listener = (fired: Event) => {
		redirected = redirectsToComposer(fired as KeyboardEvent);
	};

	window.addEventListener("keydown", listener);
	target.dispatchEvent(event);
	window.removeEventListener("keydown", listener);

	return redirected;
};

const mountElement = (html: string) => {
	const host = document.createElement("div");

	host.innerHTML = html;
	document.body.append(host);

	return host.firstElementChild as Element;
};

describe("redirectsToComposer", () => {
	it("accepts printable characters", () => {
		for (const key of ["a", "Z", "7", "?", "ä", " "]) {
			expect(press({ key })).toBe(true);
		}
	});

	it("accepts AltGr and Option characters", () => {
		expect(press({ key: "@", ctrlKey: true, altKey: true })).toBe(true);
		expect(press({ key: "å", altKey: true })).toBe(true);
	});

	it("accepts the paste shortcut", () => {
		expect(press({ key: "v", metaKey: true })).toBe(true);
		expect(press({ key: "v", ctrlKey: true })).toBe(true);
		expect(press({ key: "V", ctrlKey: true, shiftKey: true })).toBe(true);
	});

	it("rejects shortcuts and non-character keys", () => {
		expect(press({ key: "c", metaKey: true })).toBe(false);
		expect(press({ key: "k", ctrlKey: true })).toBe(false);

		for (const key of ["Tab", "Escape", "ArrowUp", "Enter", "F5"]) {
			expect(press({ key })).toBe(false);
		}
	});

	it("rejects composing and handled events", () => {
		expect(press({ key: "a", isComposing: true })).toBe(false);

		const target = mountElement("<div></div>");

		target.addEventListener("keydown", (event) => event.preventDefault());

		expect(press({ key: "a" }, target)).toBe(false);
	});

	it("rejects keys typed into editable elements", () => {
		for (const html of [
			"<input />",
			"<textarea></textarea>",
			"<select></select>",
			"<div contenteditable='true'></div>",
		]) {
			expect(press({ key: "a" }, mountElement(html))).toBe(false);
		}
	});

	it("keeps Space on interactive elements only", () => {
		const button = mountElement("<button></button>");
		const option = mountElement("<div role='option'></div>");

		expect(press({ key: " " }, button)).toBe(false);
		expect(press({ key: " " }, option)).toBe(false);
		expect(press({ key: "a" }, button)).toBe(true);
	});
});
