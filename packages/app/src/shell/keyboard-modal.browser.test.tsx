import "../app.css";
import { AttachmentAltDialog } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { installKeyboardBlur } from "./keyboard-blur";
import { installKeyboardInset } from "./keyboard-inset";

const TALL_IMAGE = `data:image/svg+xml,${encodeURIComponent(
	"<svg xmlns='http://www.w3.org/2000/svg' width='400' height='800'><rect width='400' height='800' fill='red'/></svg>",
)}`;

let dispose: (() => void) | undefined;
let teardown: (() => void) | undefined;

afterEach(() => {
	teardown?.();
	teardown = undefined;
	dispose?.();
	dispose = undefined;
	document.body.innerHTML = "";
});

const until = async (check: () => boolean, timeout = 4000) => {
	const started = performance.now();

	while (!check()) {
		if (performance.now() - started > timeout) throw new Error("timed out");

		await new Promise((resolve) => setTimeout(resolve, 20));
	}
};

const settle = () => {
	return new Promise((resolve) => setTimeout(resolve, 200));
};

const commit = (inset: number) => {
	return window.dispatchEvent(
		new CustomEvent("colibri-keyboard-inset", { detail: inset }),
	);
};

const textarea = () => {
	return document.querySelector<HTMLTextAreaElement>(
		"[data-attachment-alt-dialog] textarea",
	);
};

const dialog = () => {
	return document.querySelector<HTMLElement>("[role='dialog']") as HTMLElement;
};

const liftHost = () => {
	return dialog().closest<HTMLElement>("[data-keyboard-lift]") as HTMLElement;
};

const mount = async () => {
	const host = document.createElement("div");
	let shell: HTMLDivElement | undefined;

	document.body.append(host);

	dispose = render(
		() => (
			<div ref={shell} class="h-dvh">
				<AttachmentAltDialog
					open
					onOpenChange={() => {}}
					previewSrc={TALL_IMAGE}
					onSave={() => {}}
				/>
			</div>
		),
		host,
	);

	teardown = installKeyboardInset({ shell: () => shell });
	await until(() => !!textarea());
	await new Promise((resolve) => setTimeout(resolve, 700));
	textarea()?.focus({ preventScroll: true });
	await settle();
};

const preview = () => {
	return document.querySelector<HTMLElement>(
		"[data-attachment-alt-dialog] > div",
	) as HTMLElement;
};

const expectFieldAboveKeyboard = (inset: number) => {
	const limit = window.innerHeight - inset + 1;
	const box = dialog().getBoundingClientRect();
	const field = (textarea() as HTMLTextAreaElement).getBoundingClientRect();

	expect(box.top).toBeGreaterThanOrEqual(0);
	expect(box.bottom).toBeLessThanOrEqual(limit);
	expect(field.top).toBeGreaterThanOrEqual(box.top - 1);
	expect(field.bottom).toBeLessThanOrEqual(Math.min(limit, box.bottom + 1));
};

it("keeps the alt text field above the keyboard", async () => {
	await mount();
	commit(300);
	await settle();
	expect(liftHost().style.getPropertyValue("--keyboard-lift")).toBe("300px");
	expectFieldAboveKeyboard(300);

	commit(0);
	await settle();
	expect(liftHost().style.getPropertyValue("--keyboard-lift")).toBe("");
});

it("scrolls the dialog and keeps the preview size when space is short", async () => {
	await mount();

	const height = preview().getBoundingClientRect().height;

	expect(height).toBeGreaterThan(200);

	const inset = Math.round(window.innerHeight * 0.6);

	commit(inset);
	await settle();
	expect(preview().getBoundingClientRect().height).toBe(height);
	expect(dialog().scrollHeight).toBeGreaterThan(dialog().clientHeight);
	expectFieldAboveKeyboard(inset);
});

it("leaves the field unfocused after the keyboard closes", async () => {
	await mount();

	const removeInset = teardown;
	const removeBlur = installKeyboardBlur();

	teardown = () => {
		removeBlur();
		removeInset?.();
	};

	commit(300);
	await settle();

	const field = textarea() as HTMLTextAreaElement;
	let refocused = 0;

	field.addEventListener("focusin", () => {
		refocused += 1;
	});

	expect(document.activeElement).toBe(field);

	commit(0);
	await settle();
	expect(refocused).toBe(0);
	expect(document.activeElement).toBe(dialog());

	field.focus();
	await settle();
	expect(document.activeElement).toBe(field);
});
