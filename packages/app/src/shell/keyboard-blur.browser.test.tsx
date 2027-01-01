import { afterEach, expect, it } from "vitest";
import { installKeyboardBlur } from "./keyboard-blur";

const dispatch = (detail: unknown) => {
	window.dispatchEvent(new CustomEvent("colibri-keyboard-inset", { detail }));
};

let teardown: (() => void) | undefined;
let element: HTMLElement | undefined;

afterEach(() => {
	teardown?.();
	teardown = undefined;
	element?.remove();
	element = undefined;
});

const mount = (tag: "textarea" | "button") => {
	const node = document.createElement(tag);

	document.body.append(node);
	node.focus();
	element = node;

	return node;
};

it("blurs the focused field when the Android keyboard closes", () => {
	teardown = installKeyboardBlur();

	const field = mount("textarea");

	dispatch(300);

	expect(document.activeElement).toBe(field);

	dispatch(0);

	expect(document.activeElement).not.toBe(field);
});

it("ignores the iOS spring detail", () => {
	teardown = installKeyboardBlur();

	const field = mount("textarea");

	dispatch({ inset: 300, duration: 383 });
	dispatch({ inset: 0, duration: 383 });

	expect(document.activeElement).toBe(field);
});

it("keeps focus when the keyboard never opened", () => {
	teardown = installKeyboardBlur();

	const field = mount("textarea");

	dispatch(0);
	dispatch(0);

	expect(document.activeElement).toBe(field);
});

it("keeps focus on elements that are not editable", () => {
	teardown = installKeyboardBlur();

	const button = mount("button");

	dispatch(300);
	dispatch(0);

	expect(document.activeElement).toBe(button);
});

const mountInDialog = (focusable: boolean) => {
	const dialog = document.createElement("div");
	const field = document.createElement("textarea");

	dialog.setAttribute("role", "dialog");

	if (focusable) dialog.tabIndex = -1;

	dialog.append(field);
	document.body.append(dialog);
	field.focus();
	element = dialog;

	return { dialog, field };
};

it("moves focus to the dialog around the field", () => {
	teardown = installKeyboardBlur();

	const { dialog } = mountInDialog(true);

	dispatch(300);
	dispatch(0);

	expect(document.activeElement).toBe(dialog);
});

it("blurs the field when the dialog cannot take focus", () => {
	teardown = installKeyboardBlur();

	const { field } = mountInDialog(false);

	dispatch(300);
	dispatch(0);

	expect(document.activeElement).not.toBe(field);
});

it("stops listening after cleanup", () => {
	installKeyboardBlur()();

	const field = mount("textarea");

	dispatch(300);
	dispatch(0);

	expect(document.activeElement).toBe(field);
});
