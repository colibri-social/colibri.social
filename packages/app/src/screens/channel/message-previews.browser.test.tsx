import { afterEach, describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";
import {
	articleWithText,
	main,
	mount,
	springCard,
	until,
	wait,
} from "./desktop-test-kit";
import {
	buttonIn,
	dialogWith,
	findArticle,
	HQ_PATH,
	openMenu,
	resetMessageActions,
} from "./message-actions-test-kit";

afterEach(resetMessageActions);

describe("link previews", () => {
	it("lets a moderator hide a preview from the dialog", async () => {
		await mount();
		await findArticle("Signals docs");

		const article = () => {
			return articleWithText(main(), "Signals docs") as HTMLElement;
		};

		expect(article().querySelector("[data-link-embed]")).not.toBeNull();

		await userEvent.click(
			(await openMenu(article(), "Link previews")) as HTMLElement,
		);

		await until(() => !!document.querySelector("[data-link-previews]"));

		const dialog = dialogWith("Link previews") as HTMLElement;

		expect(dialog.textContent).toContain("docs.solidjs.com");
		expect(dialog.textContent).toContain("acting as a moderator");
		await wait(200);

		await userEvent.click(
			dialog.querySelector(
				"[data-link-preview-row] [data-switch-control]",
			) as HTMLElement,
		);

		await userEvent.click(buttonIn(dialog, "Save") as HTMLElement);
		await until(() => !article().querySelector("[data-link-embed]"));
	});

	it("removes an own preview straight away with Shift and the close button", async () => {
		await mount(HQ_PATH("announcements"));
		await findArticle("New docs for bridges");

		const article = () => {
			return articleWithText(main(), "New docs for bridges") as HTMLElement;
		};

		await until(() => !!article()?.querySelector("[data-link-embed]"));

		const remove = buttonIn(article(), "Remove link preview") as HTMLElement;

		expect(remove).toBeTruthy();

		remove.dispatchEvent(
			new MouseEvent("click", { bubbles: true, shiftKey: true }),
		);

		await until(() => !article().querySelector("[data-link-embed]"));
		expect(document.querySelector("[data-link-previews]")).toBeNull();
	});

	it("hides a preview in a thread from the close button and saves", async () => {
		await mount();

		const card = await springCard();

		(
			(card.matches("button") ? card : card.querySelector("button")) ?? card
		).click();

		const pane = () => {
			return document.querySelector("[data-shell-thread]") as HTMLElement;
		};

		const article = () => {
			return articleWithText(pane() ?? document.body, "Native apps keep");
		};

		await until(() => !!article()?.querySelector("[data-link-embed]"));

		await userEvent.click(
			buttonIn(article() as HTMLElement, "Remove link preview") as HTMLElement,
		);

		await until(() => !!document.querySelector("[data-link-previews]"));

		const dialog = dialogWith("Link previews") as HTMLElement;
		const save = buttonIn(dialog, "Save") as HTMLButtonElement;

		await until(() => !save.disabled);
		await userEvent.click(save);

		await until(
			() => !!article() && !article()?.querySelector("[data-link-embed]"),
		);
	});
});
