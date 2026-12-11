import { Modal, ModalContent } from "@colibri-social/ui";
import { render } from "solid-js/web";
import { afterEach, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	cleanupMounted,
	main,
	mainEditor,
	mount,
	until,
	wait,
} from "./desktop-test-kit";

let disposeModal: (() => void) | undefined;

afterEach(() => {
	disposeModal?.();
	disposeModal = undefined;
	cleanupMounted();
});

const composerText = () => {
	return mainEditor()?.textContent ?? "";
};

it("keeps typing out of the composer while a member popover is open", async () => {
	await mount();

	await until(
		() => !!document.querySelector("[data-shell-members] [data-member-row]"),
	);

	await wait(1000);

	const row = document.querySelector(
		"[data-shell-members] [data-member-row]",
	) as HTMLElement;

	await userEvent.click(row);
	await until(() => !!document.querySelector("[data-profile-popover]"));
	await userEvent.keyboard("x");
	await wait(300);

	expect(composerText()).toBe("");
	expect(document.querySelector("[data-profile-popover]")).not.toBeNull();
});

it("keeps typing out of the composer while a modal is open", async () => {
	await mount();
	await wait(1000);

	const host = document.createElement("div");

	document.body.append(host);

	disposeModal = render(
		() => (
			<Modal open>
				<ModalContent title="Test modal">
					<p>Nothing to type into here.</p>
				</ModalContent>
			</Modal>
		),
		host,
	);

	await until(() => !!document.querySelector("[role='dialog']"));
	await wait(300);
	await userEvent.keyboard("x");
	await wait(300);

	expect(composerText()).toBe("");
});

const blurAll = () => {
	(document.activeElement as HTMLElement | null)?.blur();
};

it("keeps a leading Space out of an empty composer", async () => {
	await mount();
	await wait(1000);

	blurAll();
	await userEvent.keyboard(" ");
	await wait(200);

	expect(main().contains(document.activeElement)).toBe(false);
	expect(composerText()).toBe("");
});

it("keeps typing out of the composer while a pointer is held", async () => {
	await mount();
	await wait(1000);

	const list = main().querySelector("[data-message-list]") as HTMLElement;

	blurAll();
	list.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
	await userEvent.keyboard("x");
	await wait(200);

	expect(composerText()).toBe("");

	list.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
	blurAll();
	await userEvent.keyboard("y");

	await until(() => composerText() === "y");
});

it("keeps typing out of a composer that something covers", async () => {
	await mount();
	await wait(1000);

	const cover = document.createElement("div");

	cover.style.cssText = "position:fixed;inset:0;z-index:9999;background:#000";
	document.body.append(cover);
	blurAll();
	await userEvent.keyboard("x");
	await wait(200);
	cover.remove();

	expect(composerText()).toBe("");
});
